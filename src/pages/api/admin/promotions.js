const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireAdmin } = require('../../../server/auth');
const { recordAudit } = require('../../../server/audit');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');

const promoSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/),
  label: z.string().trim().min(3).max(100),
  discountPercent: z.number().int().min(1).max(50),
  minTotal: z.number().finite().min(0).max(1000000000)
}).strict();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    return methodNotAllowed(res, ['GET', 'POST', 'DELETE']);
  }

  try {
    const admin = await requireAdmin(req);
    const pool = getPool();
    if (req.method === 'GET') {
      const result = await pool.query('SELECT code, data FROM app_admin_promotions ORDER BY code');
      return res.status(200).json({
        promotions: Object.fromEntries(result.rows.map(row => [row.code, row.data]))
      });
    }

    ensureSameOrigin(req);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (req.method === 'POST') {
        const promo = promoSchema.parse(requireJsonBody(req));
        const result = await client.query(
          `INSERT INTO app_admin_promotions (code, data, updated_by_user_id)
           VALUES ($1, $2::jsonb, $3)
           ON CONFLICT (code) DO NOTHING
           RETURNING code`,
          [promo.code, JSON.stringify(promo), admin.id]
        );
        if (!result.rowCount) throw new ApiError(409, 'Промокод уже существует');
        await recordAudit(client, {
          actorId: admin.id, action: 'promo_created', subjectType: 'promotion',
          subjectId: promo.code, details: { discountPercent: promo.discountPercent }
        });
        await client.query('COMMIT');
        return res.status(201).json({ promo });
      }

      const body = z.object({ code: promoSchema.shape.code }).strict().parse(requireJsonBody(req));
      const removed = await client.query(
        'DELETE FROM app_admin_promotions WHERE code = $1 RETURNING code',
        [body.code]
      );
      if (!removed.rowCount) throw new ApiError(404, 'Промокод не найден');
      await recordAudit(client, {
        actorId: admin.id, action: 'promo_deleted', subjectType: 'promotion', subjectId: body.code
      });
      await client.query('COMMIT');
      return res.status(200).json({ deleted: body.code });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('[api/admin/promotions] rollback failed', rollbackError.code || rollbackError.name);
      }
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте параметры промокода' });
    return handleApiError(res, error);
  }
}
