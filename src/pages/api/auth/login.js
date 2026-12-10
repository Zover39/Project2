const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { startEmailVerification } = require('../../../server/email');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const { normalizePhone } = require('../../../server/phone');
const { verifyPassword } = require('../../../server/password');
const { checkRateLimit } = require('../../../server/rate-limit');
const { startPhoneVerification } = require('../../../server/sms');

const requestSchema = z.object({
  phone: z.string().trim().min(3).max(40).optional(),
  email: z.string().trim().email().max(254).optional(),
  password: z.string().max(200).optional()
}).refine(value => value.phone || value.email);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  let client;
  let transactionOpen = false;
  try {
    ensureSameOrigin(req);
    if (!process.env.DATABASE_URL) throw new ApiError(503, 'DATABASE_URL не настроен');
    const body = requestSchema.parse(requireJsonBody(req));
    const pool = getPool();
    const normalizedEmail = body.email ? body.email.trim().toLowerCase() : '';
    const normalizedPhone = body.phone ? normalizePhone(body.phone) : '';
    const key = normalizedEmail || normalizedPhone;
    await checkRateLimit(pool, `login:${key}`, 10, 15 * 60);

    const result = await pool.query(
      `SELECT id, name, phone_e164, email, role, is_banned, password_hash, email_verified, created_at
         FROM users
        WHERE ($1::text IS NOT NULL AND lower(email) = lower($1))
           OR ($2::text IS NOT NULL AND phone_e164 = $2)
        LIMIT 1`,
      [normalizedEmail || null, normalizedPhone || null]
    );
    if (!result.rowCount) {
      throw new ApiError(normalizedEmail ? 401 : 404, normalizedEmail ? 'Неверный email или пароль' : 'Аккаунт не найден');
    }
    const row = result.rows[0];
    if (row.is_banned) throw new ApiError(403, 'Аккаунт ограничен');

    if (normalizedEmail) {
      if (!body.password || !verifyPassword(body.password, row.password_hash)) {
        throw new ApiError(401, 'Неверный email или пароль');
      }
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;
      const challenge = await startEmailVerification(client, {
        email: row.email,
        userId: row.id,
        intent: 'login'
      });
      await client.query('COMMIT');
      transactionOpen = false;
      return res.status(202).json({
        verificationRequired: true,
        email: challenge.email,
        intent: 'login',
        delivery: challenge.delivery
      });
    }

    if (body.password && !verifyPassword(body.password, row.password_hash)) {
      throw new ApiError(401, 'Неверный номер или пароль');
    }

    const verification = await startPhoneVerification(pool, row.phone_e164);
    return res.status(202).json({
      verificationRequired: true,
      phone: row.phone_e164,
      intent: 'login',
      ...verification
    });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Введите email или телефон и пароль/код' });
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/auth/login] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
