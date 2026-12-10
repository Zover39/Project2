const { z } = require('zod');
const { getPool } = require('../../../../server/db');
const { startEmailVerification } = require('../../../../server/email');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../../server/http');
const { checkRateLimit } = require('../../../../server/rate-limit');

const requestSchema = z.object({
  email: z.string().trim().email().max(254)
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
    const normalizedEmail = body.email.trim().toLowerCase();
    const pool = getPool();
    const clientIp = req.headers['x-forwarded-for']?.toString().split(',')[0].trim()
      || req.socket?.remoteAddress
      || 'unknown';
    await checkRateLimit(pool, `reset-request:email:${normalizedEmail}`, 5, 60 * 60);
    await checkRateLimit(pool, `reset-request:ip:${clientIp}`, 15, 60 * 60);

    const result = await pool.query(
      `SELECT id, email, is_banned
         FROM users
        WHERE lower(email) = lower($1)
        LIMIT 1`,
      [normalizedEmail]
    );
    if (!result.rowCount) {
      throw new ApiError(404, 'Аккаунт с таким email не найден');
    }
    const row = result.rows[0];
    if (row.is_banned) throw new ApiError(403, 'Аккаунт ограничен');

    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;
    const challenge = await startEmailVerification(client, {
      email: row.email,
      userId: row.id,
      intent: 'reset'
    });
    await client.query('COMMIT');
    transactionOpen = false;

    return res.status(202).json({
      resetRequired: true,
      email: challenge.email,
      intent: 'reset',
      delivery: challenge.delivery
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Введите корректный email' });
    }
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/auth/password/reset-request] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
