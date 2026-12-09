const { z } = require('zod');
const localDb = require('../../../../server/local-db');
const { sendVerificationCode } = require('../../../../server/email');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody, ApiError } = require('../../../../server/http');

const requestSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  intent: z.enum(['register', 'login'])
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['POST'].includes(req.method)) return methodNotAllowed(res, ['POST']);
  try {
    ensureSameOrigin(req);
    const body = requestSchema.parse(requireJsonBody(req));
    if (process.env.AUTH_BACKEND_MODE !== 'sqlite') {
      throw new ApiError(503, 'Подтверждение email пока настроено только для локального SQLite backend');
    }
    const user = localDb.verifyEmailChallenge(body);
    if (!user) throw new ApiError(401, 'Код неверный, просрочен или превышено число попыток');
    const verifiedUser = localDb.markEmailVerified(user.id, body.email);
    if (!verifiedUser) throw new ApiError(404, 'Аккаунт для подтверждения не найден');
    const token = localDb.createSession(verifiedUser.id);
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `astana_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}${secure}`);
    return res.status(200).json({ user: verifiedUser });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Введите email и шестизначный код из письма' });
    return handleApiError(res, error);
  }
}
