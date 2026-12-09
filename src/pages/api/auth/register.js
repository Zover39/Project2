import {
  addLog, addUser, createSession, getUsers, hashPassword,
  normalizePhoneDigits, phonesMatch, sanitizeUser
} from '../../../server/store';
const localDb = require('../../../server/local-db');
const { randomUUID } = require('node:crypto');
const { sendVerificationCode } = require('../../../server/email');
const { ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  try {
    ensureSameOrigin(req);
    requireJsonBody(req);
  } catch (error) {
    return handleApiError(res, error);
  }

  const { name, phone, email = '', password = '' } = req.body || {};
  const trimmedName = String(name || '').trim();
  const trimmedPhone = String(phone || '').trim();
  const trimmedEmail = String(email || '').trim();

  if (process.env.AUTH_BACKEND_MODE === 'sqlite') {
    if (trimmedName.length < 2) return res.status(400).json({ error: 'Укажите имя (минимум 2 символа)' });
    if (localDb.normalizePhoneDigits(trimmedPhone).length < 10) return res.status(400).json({ error: 'Введите корректный номер телефона' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) return res.status(400).json({ error: 'Введите корректный email' });
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Пароль должен содержать минимум 8 символов' });
    }
    try {
      localDb.checkAuthRateLimit(`register:phone:${localDb.normalizePhoneDigits(trimmedPhone)}`, 3, 60 * 60);
      localDb.checkAuthRateLimit(`register:email:${trimmedEmail.toLowerCase()}`, 5, 60 * 60);
    } catch (error) {
      return handleApiError(res, error);
    }
    const existingPhone = localDb.findUserByPhone(trimmedPhone);
    if (existingPhone) {
      return res.status(409).json({ error: 'Аккаунт с таким номером уже существует. Войдите по email и паролю!' });
    }
    if (localDb.findUserByEmail(trimmedEmail)) {
      return res.status(409).json({ error: 'Аккаунт с таким email уже существует' });
    }
    const id = randomUUID();
    const user = localDb.createUser({ id, name: trimmedName, phone: trimmedPhone, email: trimmedEmail, password });
    const code = localDb.startEmailChallenge({ email: trimmedEmail, userId: id, intent: 'register' });
    const delivery = await sendVerificationCode(trimmedEmail, code);
    return res.status(202).json({ verificationRequired: true, email: trimmedEmail, delivery });
  }

  if (trimmedName.length < 2) {
    return res.status(400).json({ error: 'Укажите имя (минимум 2 символа)' });
  }
  if (normalizePhoneDigits(trimmedPhone).length < 6) {
    return res.status(400).json({ error: 'Введите корректный номер телефона' });
  }
  if (trimmedEmail && !trimmedEmail.includes('@')) {
    return res.status(400).json({ error: 'Введите корректный email' });
  }

  const existing = getUsers().find(
    (u) => u.status !== 'Staff' && phonesMatch(u.phone, trimmedPhone)
  );
  if (existing) {
    return res.status(409).json({
      error: 'Аккаунт с таким номером уже существует. Войдите по номеру!'
    });
  }

  const newUser = {
    id: `u-${Date.now()}`,
    name: trimmedName,
    phone: trimmedPhone,
    email: trimmedEmail,
    ...(password ? { passwordHash: hashPassword(password) } : {}),
    ltv: 0,
    status: 'Standard',
    isBanned: false,
    createdAt: new Date().toLocaleDateString('ru-RU')
  };

  addUser(newUser);
  const token = createSession(newUser.id);
  addLog({
    id: Date.now(),
    time: new Date().toLocaleString('ru-RU'),
    action: 'Регистрация (API)',
    details: `Создан аккаунт: ${newUser.name} (${newUser.phone})`,
    type: 'СИСТЕМА'
  });

  res.setHeader(
    'Set-Cookie',
    `at_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`
  );
  return res.status(201).json({ user: sanitizeUser(newUser), token });
}
