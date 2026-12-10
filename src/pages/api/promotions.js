const { getPool } = require('../../server/db');
const { handleApiError, methodNotAllowed } = require('../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    const result = await getPool().query(
      'SELECT code, data FROM app_admin_promotions ORDER BY code'
    );
    return res.status(200).json({
      promotions: Object.fromEntries(result.rows.map(row => [row.code, row.data]))
    });
  } catch (error) {
    return handleApiError(res, error);
  }
}
