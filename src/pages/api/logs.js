const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../server/db');
const { requireAdmin } = require('../../server/auth');
const { recordAudit } = require('../../server/audit');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../server/http');

const logSchema = z.object({
  action: z.string().trim().min(1).max(80),
  details: z.string().max(1000).optional().default(''),
  type: z.string().trim().max(40).optional().default('СИСТЕМА')
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return methodNotAllowed(res, ['GET', 'POST']);
  try {
    const admin = await requireAdmin(req);
    const pool = getPool();
    if (req.method === 'GET') {
      const result = await pool.query(
        `SELECT a.id, a.action, a.subject_type, a.subject_id, a.details, a.created_at, u.name AS actor_name
           FROM audit_events a LEFT JOIN users u ON u.id = a.actor_user_id
          ORDER BY a.created_at DESC LIMIT 500`
      );
      return res.status(200).json({
        logs: result.rows.map(row => ({
          id: row.id,
          action: row.action,
          type: 'СИСТЕМА',
          time: new Date(row.created_at).toLocaleString('ru-RU'),
          details: [row.actor_name, row.subject_type, row.subject_id, JSON.stringify(row.details || {})]
            .filter(Boolean).join(' · ')
        }))
      });
    }

    ensureSameOrigin(req);
    const body = logSchema.parse(requireJsonBody(req));
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await recordAudit(client, {
        actorId: admin.id,
        action: body.action,
        subjectType: 'manual_log',
        subjectId: randomUUID(),
        details: { text: body.details, type: body.type }
      });
      await client.query('COMMIT');
      return res.status(201).json({ ok: true });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('[api/logs] rollback failed', rollbackError.code || rollbackError.name);
      }
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте поля журнала' });
    return handleApiError(res, error);
  }
}
