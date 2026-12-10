const { z } = require('zod');
const { getPool } = require('../../server/db');
const { requireAdmin } = require('../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PATCH'].includes(req.method)) return methodNotAllowed(res, ['GET', 'PATCH']);
  try {
    const admin = await requireAdmin(req);
    const pool = getPool();
    if (req.method === 'GET') {
      const result = await pool.query(
        `SELECT id, name, phone_e164, email, role, is_banned, created_at
           FROM users ORDER BY created_at DESC`
      );
      return res.status(200).json({
        users: result.rows.map(user => ({
          id: user.id,
          name: user.name,
          phone: user.phone_e164,
          email: user.email || '',
          role: user.role,
          isBanned: user.is_banned,
          createdAt: user.created_at
        }))
      });
    }

    ensureSameOrigin(req);
    const body = z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(2).max(100).optional(),
      isBanned: z.boolean().optional()
    }).refine(value => (value.name !== undefined) !== (value.isBanned !== undefined)).parse(requireJsonBody(req));
    if (body.id === admin.id && body.isBanned) throw new ApiError(400, 'Нельзя ограничить собственный аккаунт');
    const result = await pool.query(
      `UPDATE users SET name = COALESCE($1, name), is_banned = COALESCE($2, is_banned), updated_at = now()
        WHERE id = $3 RETURNING id, name, phone_e164, email, role, is_banned, created_at`,
      [body.name ?? null, body.isBanned ?? null, body.id]
    );
    if (!result.rowCount) throw new ApiError(404, 'Пользователь не найден');
    await pool.query(
      `INSERT INTO audit_events (id, actor_user_id, action, subject_type, subject_id, details)
       VALUES (gen_random_uuid(), $1, $2, 'user', $3, $4::jsonb)`,
      [admin.id, body.name !== undefined ? 'user_name_updated' : body.isBanned ? 'user_blocked' : 'user_unblocked',
        body.id, JSON.stringify(body.name !== undefined ? { name: body.name } : { isBanned: body.isBanned })]
    );
    return res.status(200).json({ user: result.rows[0] });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте данные пользователя' });
    return handleApiError(res, error);
  }
}
