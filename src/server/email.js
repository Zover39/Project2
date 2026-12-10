const nodemailer = require('nodemailer');

async function sendVerificationCode(email, code) {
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
    console.info(`[auth] Email verification code for ${email}: ${code}`);
    return 'console';
  }

  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port');
  }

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
      subject: 'Код подтверждения Astana Travel',
      text: `Ваш код подтверждения: ${code}. Код действует 10 минут. Если вы не запрашивали его, проигнорируйте письмо.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;color:#0f172a"><div style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#4f46e5">ASTANA TRAVEL</div><h1 style="font-size:22px">Подтвердите вход</h1><p style="color:#475569">Введите этот код на сайте. Он действует 10 минут.</p><div style="margin:24px 0;padding:18px;border-radius:14px;background:#eef2ff;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:#3730a3">${code}</div><p style="font-size:12px;color:#64748b">Если вы не запрашивали код, просто проигнорируйте это письмо.</p></div>`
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

module.exports = { sendVerificationCode };
