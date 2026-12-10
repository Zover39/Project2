const { getCurrentUser } = require('../../../server/auth');
const { getUserBySessionToken } = require('../../../server/local-db');
const { handleApiError, methodNotAllowed } = require('../../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  if (!process.env.DATABASE_URL) {
    if (process.env.AUTH_BACKEND_MODE === 'sqlite') {
      const cookieHeader = req.headers.cookie || '';
      const pair = cookieHeader.split(';').map(value => value.trim())
        .find(value => value.startsWith('astana_session=') || value.startsWith('at_session='));
      const token = pair ? decodeURIComponent(pair.slice(pair.indexOf('=') + 1)) : '';
      const user = getUserBySessionToken(token);
      return res.status(200).json({ mode: 'backend', authMethod: 'email', user });
    }
    return res.status(200).json({
      mode: process.env.NODE_ENV === 'production' ? 'unavailable' : 'demo',
      user: null
    });
  }
  try {
    const user = await getCurrentUser(req);
    return res.status(200).json({ mode: 'backend', authMethod: 'sms', user });
  } catch (error) {
    return handleApiError(res, error);
  }
}
