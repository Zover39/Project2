import {
  addLog, createSession, getUsers, normalizePhoneDigits,
  phonesMatch, sanitizeUser, verifyPassword
} from '../../../server/store';
const localDb = require('../../../server/local-db');
const { sendVerificationCode } = require('../../../server/email');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    ensureSameOrigin(req);
    const { phone, email = '', userId, password = '' } = requireJsonBody(req);
    if (process.env.AUTH_BACKEND_MODE === 'sqlite') {
      let user = null;
      if (email) {
        localDb.checkAuthRateLimit(`login:${String(email).trim().toLowerCase()}`, 10, 15 * 60);
        user = localDb.authenticateEmail(email, password);
        if (!user) return res.status(401).json({ error: 'Неверный email или пароль' });
      } else if (phone && password) {
        user = localDb.authenticatePhone(phone, password);
        if (!user) return res.status(401).json({ error: 'Неверный номер или пароль' });
      } else {
        user = userId ? localDb.findUserById(userId) : localDb.findUserByPhone(phone);
      }
      if (!user) return res.status(404).json({ error: 'Аккаунт не найден. Создайте новый профиль!' });
      if (user.isBanned) return res.status(403).json({ error: 'Этот аккаунт заблокирован модератором' });
      if (!email || !user.email) return res.status(400).json({ error: 'Вход в этом режиме выполняется по email и паролю' });
      const code = localDb.startEmailChallenge({ email: user.email, userId: user.id, intent: 'login' });
      const delivery = await sendVerificationCode(user.email, code);
      return res.status(202).json({ verificationRequired: true, email: user.email, delivery });
    }

    const users = getUsers().filter((u) => u.status !== 'Staff');
    let user = null;
    if (userId) {
      user = users.find((u) => u.id === userId) || null;
    } else {
      if (normalizePhoneDigits(phone).length < 6) {
        return res.status(400).json({ error: 'Введите корректный номер телефона' });
      }
      user = users.find((u) => phonesMatch(u.phone, phone)) || null;
    }

    if (!user) return res.status(404).json({ error: 'Аккаунт не найден. Создайте новый профиль!' });
    if (user.isBanned) return res.status(403).json({ error: 'Этот аккаунт заблокирован модератором' });
    if (user.passwordHash && password && !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Неверный пароль' });
    }

    const token = createSession(user.id);
    addLog({
      id: Date.now(),
      time: new Date().toLocaleString('ru-RU'),
      action: 'Вход в аккаунт (API)',
      details: `Активный профиль: ${user.name}`,
      type: 'СИСТЕМА'
    });

    res.setHeader(
      'Set-Cookie',
      `at_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`
    );
    return res.status(200).json({ user: sanitizeUser(user), token });
  } catch (error) {
    return handleApiError(res, error);
  }
}
