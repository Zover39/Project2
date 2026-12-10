const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { startEmailVerification } = require('../../../server/email');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const { hashPassword } = require('../../../server/password');
const { normalizePhone } = require('../../../server/phone');
const { checkRateLimit } = require('../../../server/rate-limit');
const { startPhoneVerification } = require('../../../server/sms');

const requestSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(3).max(40),
  email: z.union([z.literal(''), z.string().trim().email().max(254)]).optional().default(''),
  password: z.string().max(200).optional()
}).strict();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  let client;
  let transactionOpen = false;
  try {
    ensureSameOrigin(req);
    if (!process.env.DATABASE_URL) throw new ApiError(503, 'DATABASE_URL не настроен');
    const body = requestSchema.parse(requireJsonBody(req));
    const phone = normalizePhone(body.phone);
    const email = body.email ? body.email.trim().toLowerCase() : '';
    const pool = getPool();
    const clientIp = req.headers['x-forwarded-for']?.toString().split(',')[0].trim()
      || req.socket?.remoteAddress
      || 'unknown';
    await checkRateLimit(pool, `register:phone:${phone}`, 3, 60 * 60);
    if (email) {
      await checkRateLimit(pool, `register:email:${email}`, 5, 60 * 60);
    }
    await checkRateLimit(pool, `register:ip:${clientIp}`, 12, 60 * 60);

    const existing = await pool.query(
      'SELECT 1 FROM users WHERE phone_e164 = $1 OR ($2 <> \'\' AND lower(email) = lower($2)) LIMIT 1',
      [phone, email]
    );
    if (existing.rowCount) {
      throw new ApiError(409, 'Аккаунт с таким телефоном или email уже существует');
    }

    if (email) {
      if (!body.password || body.password.length < 8) {
        throw new ApiError(400, 'Пароль должен содержать минимум 8 символов');
      }
      const userId = randomUUID();
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;
      await client.query(
        `INSERT INTO users (id, name, phone_e164, email, password_hash, email_verified)
         VALUES ($1, $2, $3, $4, $5, false)`,
        [userId, body.name.trim(), phone, email, hashPassword(body.password)]
      );
      const challenge = await startEmailVerification(client, {
        email,
        userId,
        intent: 'register'
      });
      await client.query('COMMIT');
      transactionOpen = false;
      return res.status(202).json({
        verificationRequired: true,
        email: challenge.email,
        intent: 'register',
        delivery: challenge.delivery
      });
    }

    const verification = await startPhoneVerification(pool, phone);
    return res.status(202).json({
      verificationRequired: true,
      phone,
      name: body.name,
      email: '',
      intent: 'register',
      ...verification
    });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте имя, телефон, email и пароль' });
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/auth/register] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
