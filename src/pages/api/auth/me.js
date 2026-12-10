const { getCurrentUser } = require('../../../server/auth');
const { handleApiError, methodNotAllowed } = require('../../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    if (!process.env.DATABASE_URL) throw Object.assign(new Error('DATABASE_URL is required'), { statusCode: 503 });
    const user = await getCurrentUser(req);
    return res.status(200).json({ mode: 'backend', authMethod: 'email', user });
  } catch (error) {
    return handleApiError(res, error);
  }
}
