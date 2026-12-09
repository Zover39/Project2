const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../../../server/db');
const { requireAdmin } = require('../../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../../server/http');
const localDb = require('../../../../server/local-db');

const requestSchema = z.object({
  isBanned: z.boolean().optional(),
  name: z.string().trim().min(2).max(100).optional()
}).refine(body => (body.isBanned !== undefined) !== (body.name !== undefined));
const userIdSchema = z.string().uuid();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'PATCH') return methodNotAllowed(res, ['PATCH']);
  let client;
  let transactionOpen = false;
  try {
    ensureSameOrigin(req);
    const body = requestSchema.parse(requireJsonBody(req));
    const admin = await requireAdmin(req);
    const userId = process.env.AUTH_BACKEND_MODE === 'sqlite' ? String(req.query.userId) : userIdSchema.parse(req.query.userId);
    if (userId === admin.id && body.isBanned !== undefined) throw new ApiError(400, 'Нельзя ограничить собственный аккаунт');
    if (!process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite') {
      if (!localDb.findUserById(userId)) throw new ApiError(404, 'Пользователь не найден');
      const user = localDb.updateUser(userId, body.name !== undefined
        ? { name: body.name }
        : { is_banned: body.isBanned });
      return res.status(200).json({ user });
    }
    client = await getPool().connect();
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query(
      `UPDATE users SET
          name = COALESCE($1, name),
          is_banned = COALESCE($2, is_banned),
          updated_at = now()
        WHERE id = $3
        RETURNING id, name, phone_e164, email, role, is_banned, created_at`,
      [body.name ?? null, body.isBanned ?? null, userId]
    );
    if (!result.rowCount) throw new ApiError(404, 'Пользователь не найден');
    await client.query(
      `INSERT INTO audit_events (id, actor_user_id, action, subject_type, subject_id, details)
       VALUES ($1, $2, $3, 'user', $4, $5::jsonb)`,
      [
        randomUUID(),
        admin.id,
        body.name !== undefined ? 'user_name_updated' : body.isBanned ? 'user_blocked' : 'user_unblocked',
        userId,
        JSON.stringify(body.name !== undefined ? { name: body.name } : { isBanned: body.isBanned })
      ]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return res.status(200).json({ user: result.rows[0] });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Укажите новое имя или статус блокировки' });
    return handleApiError(res, error);
  } finally {
    if (client) {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[api/admin/users] rollback failed', rollbackError.code || rollbackError.name);
        }
      }
      client.release();
    }
  }
}
