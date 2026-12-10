import { generateHotels } from '../../data/appData';
import { buildDefaultDestinationDirectory } from '../../utils/destinations';

const { z } = require('zod');
const { getPool } = require('../../server/db');
const { requireAdmin } = require('../../server/auth');
const { recordAudit } = require('../../server/audit');
const { seedCatalog } = require('../../server/catalog');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../server/http');

const aliases = z.array(z.string().trim().min(1).max(100)).max(30);
const directorySchema = z.array(z.object({
  name: z.string().trim().min(1).max(80),
  aliases,
  cities: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    aliases
  })).max(300)
})).max(200);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PUT'].includes(req.method)) return methodNotAllowed(res, ['GET', 'PUT']);
  try {
    if (req.method === 'GET') {
      const pool = getPool();
      let result = await pool.query("SELECT data FROM app_destinations WHERE id = 'main'");
      if (!result.rowCount) {
        await seedCatalog(pool, generateHotels(), buildDefaultDestinationDirectory());
        result = await pool.query("SELECT data FROM app_destinations WHERE id = 'main'");
      }
      return res.status(200).json({ destinations: result.rows[0]?.data || [] });
    }

    ensureSameOrigin(req);
    const admin = await requireAdmin(req);
    const directory = directorySchema.parse(requireJsonBody(req));
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO app_destinations (id, data, updated_at, updated_by_user_id)
         VALUES ('main', $1::jsonb, now(), $2)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now(),
           updated_by_user_id = EXCLUDED.updated_by_user_id`,
        [JSON.stringify(directory), admin.id]
      );
      await recordAudit(client, {
        actorId: admin.id, action: 'destination_directory_updated', subjectType: 'destination_directory',
        subjectId: 'main', details: { countryCount: directory.length }
      });
      await client.query('COMMIT');
      return res.status(200).json({ destinations: directory });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('[api/destinations] rollback failed', rollbackError.code || rollbackError.name);
      }
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте справочник направлений' });
    return handleApiError(res, error);
  }
}
