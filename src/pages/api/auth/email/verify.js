const { z } = require('zod');
const { getPool } = require('../../../../server/db');
const { recordAudit } = require('../../../../server/audit');
const { createSession, serializeUser, writeSessionCookie } = require('../../../../server/auth');
const { verifyEmailCode } = require('../../../../server/email');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../../server/http');
const { checkRateLimit } = require('../../../../server/rate-limit');

const requestSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  intent: z.enum(['register', 'login'])
});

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
    await checkRateLimit(pool, `verify-email:${normalizedEmail}`, 8, 60 * 60);
    await checkRateLimit(pool, `verify-email-ip:${clientIp}`, 20, 60 * 60);

    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;

    const verified = await verifyEmailCode(client, {
      email: normalizedEmail,
      code: body.code,
      intent: body.intent
    });
    if (!verified) {
      await client.query('COMMIT');
      transactionOpen = false;
      throw new ApiError(401, 'Код неверный, просрочен или превышено число попыток');
    }

    const userResult = await client.query(
      `UPDATE users
          SET email_verified = true, updated_at = now()
        WHERE id = $1 AND lower(email) = lower($2)
        RETURNING id, name, phone_e164, email, role, is_banned, email_verified, created_at`,
      [verified.userId, normalizedEmail]
    );
    if (!userResult.rowCount) {
      throw new ApiError(404, 'Аккаунт для подтверждения не найден');
    }

    const user = serializeUser(userResult.rows[0]);
    if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');

    await recordAudit(client, {
      actorId: user.id,
      action: body.intent === 'register' ? 'account_registered_email' : 'account_login_email',
      subjectType: 'user',
      subjectId: user.id
    });

    const sessionToken = await createSession(client, user.id);
    await client.query('DELETE FROM sessions WHERE expires_at <= now()');
    await client.query('COMMIT');
    transactionOpen = false;
    writeSessionCookie(res, sessionToken);
    return res.status(200).json({ user });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Введите email и шестизначный код из письма' });
    }
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/auth/email/verify] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
