const { z } = require('zod');
const { getPool } = require('../../../../server/db');
const { recordAudit } = require('../../../../server/audit');
const { createSession, serializeUser, writeSessionCookie } = require('../../../../server/auth');
const { verifyEmailCode } = require('../../../../server/email');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../../server/http');
const { hashPassword } = require('../../../../server/password');
const { checkRateLimit } = require('../../../../server/rate-limit');

const requestSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(200)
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
    await checkRateLimit(pool, `reset-confirm:email:${normalizedEmail}`, 8, 60 * 60);
    await checkRateLimit(pool, `reset-confirm:ip:${clientIp}`, 20, 60 * 60);

    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;

    const verified = await verifyEmailCode(client, {
      email: normalizedEmail,
      code: body.code,
      intent: 'reset'
    });
    if (!verified) {
      await client.query('COMMIT');
      transactionOpen = false;
      throw new ApiError(401, 'Код неверный, просрочен или превышено число попыток');
    }

    const userResult = await client.query(
      `UPDATE users
          SET password_hash = $1,
              email_verified = true,
              updated_at = now()
        WHERE id = $2 AND lower(email) = lower($3)
        RETURNING id, name, phone_e164, email, role, is_banned, email_verified, created_at`,
      [hashPassword(body.newPassword), verified.userId, normalizedEmail]
    );
    if (!userResult.rowCount) {
      throw new ApiError(404, 'Аккаунт для сброса пароля не найден');
    }

    const user = serializeUser(userResult.rows[0]);
    if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');

    await client.query('DELETE FROM sessions WHERE user_id = $1 OR expires_at <= now()', [user.id]);
    await recordAudit(client, {
      actorId: user.id,
      action: 'account_password_reset',
      subjectType: 'user',
      subjectId: user.id
    });

    const sessionToken = await createSession(client, user.id);
    await client.query('COMMIT');
    transactionOpen = false;
    writeSessionCookie(res, sessionToken);
    return res.status(200).json({ user });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Укажите email, шестизначный код и новый пароль (минимум 8 символов)' });
    }
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/auth/password/reset-confirm] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
