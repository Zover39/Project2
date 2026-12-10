const { getPool } = require('../../../server/db');
const { clearSessionCookie, getSessionToken, hashToken } = require('../../../server/auth');
const { ensureSameOrigin, handleApiError, methodNotAllowed } = require('../../../server/http');
const localDb = require('../../../server/local-db');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    ensureSameOrigin(req);
    const token = getSessionToken(req);
    if (!process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite') {
      localDb.deleteSession(token);
      clearSessionCookie(res);
      res.setHeader('Set-Cookie', [
        'astana_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
        'at_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
      ]);
      return res.status(200).json({ ok: true });
    }
    if (token && process.env.DATABASE_URL) {
      await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
    }
    clearSessionCookie(res);
    return res.status(200).json({ ok: true });
  } catch (error) {
    return handleApiError(res, error);
  }
}
