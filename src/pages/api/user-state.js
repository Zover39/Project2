const { z } = require('zod');
const { getPool } = require('../../server/db');
const { requireUser } = require('../../server/auth');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../server/http');

const stateSchema = z.object({
  key: z.string().min(1).max(100),
  value: z.unknown()
}).superRefine((state, context) => {
  if (Buffer.byteLength(JSON.stringify(state.value), 'utf8') > 50000) {
    context.addIssue({ code: 'custom', message: 'Слишком большой объём данных' });
  }
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PUT'].includes(req.method)) return methodNotAllowed(res, ['GET', 'PUT']);
  try {
    const user = await requireUser(req);
    if (req.method === 'GET') {
      const result = await getPool().query(
        'SELECT data FROM app_user_state WHERE user_id = $1',
        [user.id]
      );
      return res.status(200).json({ state: result.rows[0]?.data || {} });
    }

    ensureSameOrigin(req);
    const body = stateSchema.parse(requireJsonBody(req));
    const result = await getPool().query(
      `INSERT INTO app_user_state (user_id, data, updated_at)
       VALUES ($1, jsonb_build_object($2, $3::jsonb), now())
       ON CONFLICT (user_id) DO UPDATE SET
         data = app_user_state.data || EXCLUDED.data,
         updated_at = now()
       RETURNING data`,
      [user.id, body.key, JSON.stringify(body.value)]
    );
    return res.status(200).json({ state: result.rows[0].data });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Некорректное состояние профиля' });
    return handleApiError(res, error);
  }
}
