const { randomBytes, randomInt, scryptSync, timingSafeEqual } = require('node:crypto');
const nodemailer = require('nodemailer');
const { ApiError } = require('./http');

const EMAIL_TEMPLATES = {
  login: {
    subject: 'Код подтверждения Astana Travel',
    heading: 'Подтвердите вход',
    text: code => `Ваш код подтверждения: ${code}. Код действует 10 минут. Если вы не запрашивали его, проигнорируйте письмо.`
  },
  register: {
    subject: 'Подтверждение регистрации Astana Travel',
    heading: 'Подтвердите регистрацию',
    text: code => `Ваш код для завершения регистрации: ${code}. Код действует 10 минут. Если вы не регистрировались на сайте, проигнорируйте письмо.`
  },
  reset: {
    subject: 'Сброс пароля Astana Travel',
    heading: 'Сброс пароля',
    text: code => `Ваш код для сброса пароля: ${code}. Код действует 10 минут. Если вы не запрашивали сброс пароля, проигнорируйте письмо.`
  }
};

async function sendVerificationCode(email, code, { intent = 'login' } = {}) {
  const {
    SMTP_HOST,
    SMTP_PORT = '465',
    SMTP_USER,
    SMTP_PASS,
    SMTP_FROM
  } = process.env;

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    if (process.env.NODE_ENV === 'production') {
      const error = new Error('Email delivery is not configured');
      error.statusCode = 503;
      throw error;
    }
    console.info(`[auth] Email verification code (${intent}) for ${email}: ${code}`);
    return 'console';
  }

  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port');
  }

  const template = EMAIL_TEMPLATES[intent] || EMAIL_TEMPLATES.login;
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS.replace(/\s/g, '') }
  });
  try {
    await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to: email,
      subject: template.subject,
      text: template.text(code),
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;color:#0f172a"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#4f46e5">ASTANA TRAVEL</div><h1 style="font-size:22px">${template.heading}</h1><p style="color:#475569">Введите этот код на сайте. Он действует 10 минут.</p><div style="margin:24px 0;padding:18px;border-radius:14px;background:#eef2ff;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:#3730a3">${code}</div><p style="font-size:12px;color:#64748b">Если вы не запрашивали код, просто проигнорируйте это письмо.</p></div>`
    });
  } catch (error) {
    const deliveryError = new Error(error.code === 'EAUTH'
      ? 'Gmail отклонил SMTP-вход. Проверьте SMTP_USER и пароль приложения Google; обычный пароль Gmail не подходит.'
      : 'Не удалось отправить письмо через Gmail. Проверьте SMTP-настройки и попробуйте позже.');
    deliveryError.statusCode = error.code === 'EAUTH' ? 503 : 502;
    throw deliveryError;
  }
  return 'email';
}

async function startEmailVerification(client, { email, userId, intent }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const recent = await client.query(
    `SELECT 1 FROM email_verification_challenges
      WHERE email = $1 AND last_sent_at > now() - interval '60 seconds'`,
    [normalizedEmail]
  );
  if (recent.rowCount) {
    throw new ApiError(429, 'Подождите минуту перед повторной отправкой кода');
  }

  const code = String(randomInt(100000, 1000000));
  const salt = randomBytes(16).toString('hex');
  const codeHash = scryptSync(code, salt, 64).toString('hex');

  await client.query(
    `INSERT INTO email_verification_challenges (email, user_id, intent, code_salt, code_hash, expires_at, attempts, last_sent_at)
     VALUES ($1, $2, $3, $4, $5, now() + interval '10 minutes', 0, now())
     ON CONFLICT (email) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           intent = EXCLUDED.intent,
           code_salt = EXCLUDED.code_salt,
           code_hash = EXCLUDED.code_hash,
           expires_at = EXCLUDED.expires_at,
           attempts = 0,
           last_sent_at = now()`,
    [normalizedEmail, userId, intent, salt, codeHash]
  );

  const delivery = await sendVerificationCode(normalizedEmail, code, { intent });
  return { email: normalizedEmail, delivery };
}

async function verifyEmailCode(client, { email, code, intent }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const result = await client.query(
    `SELECT user_id, code_salt, code_hash, attempts
       FROM email_verification_challenges
      WHERE email = $1 AND intent = $2 AND expires_at > now()
      FOR UPDATE`,
    [normalizedEmail, intent]
  );
  if (result.rowCount === 0 || result.rows[0].attempts >= 5) return null;

  const challenge = result.rows[0];
  const actualHash = scryptSync(String(code), challenge.code_salt, 64);
  const expectedHash = Buffer.from(challenge.code_hash, 'hex');
  if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
    await client.query(
      'UPDATE email_verification_challenges SET attempts = attempts + 1 WHERE email = $1',
      [normalizedEmail]
    );
    return null;
  }

  await client.query('DELETE FROM email_verification_challenges WHERE email = $1', [normalizedEmail]);
  return { userId: challenge.user_id, email: normalizedEmail };
}

async function sendNotificationEmail(email, { subject, heading, body, badgeText = '' }) {
  const to = String(email || '').trim().toLowerCase();
  if (!to) return 'skipped';

  const {
    SMTP_HOST,
    SMTP_PORT = '465',
    SMTP_USER,
    SMTP_PASS,
    SMTP_FROM
  } = process.env;

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[notify] Email to ${to}: ${subject} — ${body}`);
    }
    return 'console';
  }

  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 'skipped';

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS.replace(/\s/g, '') }
  });
  try {
    await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to,
      subject,
      text: `${heading}\n\n${body}${badgeText ? `\n\n${badgeText}` : ''}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#0f172a"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#4f46e5">ASTANA TRAVEL</div><h1 style="font-size:20px;margin-top:12px">${heading}</h1><p style="color:#475569;line-height:1.6">${body}</p>${badgeText ? `<div style="margin:20px 0;padding:14px 18px;border-radius:12px;background:#eef2ff;font-weight:bold;color:#3730a3">${badgeText}</div>` : ''}<p style="font-size:12px;color:#64748b">Это автоматическое уведомление Astana Travel.</p></div>`
    });
    return 'email';
  } catch (error) {
    console.error('[email] notification failed', error.code || error.message);
    return 'failed';
  }
}

module.exports = { sendVerificationCode, startEmailVerification, verifyEmailCode, sendNotificationEmail };
