require('dotenv').config({ path: '.env.local' });
require('dotenv').config();
const { createHash, randomInt, randomBytes, scryptSync } = require('node:crypto');
const { Pool } = require('pg');

const botToken = process.env.TELEGRAM_BOT_TOKEN;
if (!botToken) {
  throw new Error('Set TELEGRAM_BOT_TOKEN in .env.local before starting the Telegram bot');
}
if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL in .env.local before starting the Telegram bot');
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const apiUrl = `https://api.telegram.org/bot${botToken}`;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function telegramRequest(method, payload) {
  const response = await fetch(`${apiUrl}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(`Telegram ${method} failed (${response.status})`);
  }
  return result.result;
}

async function sendMessage(chatId, text) {
  await telegramRequest('sendMessage', { chat_id: chatId, text });
}

async function issueCodeForRequest(token, chatId) {
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const client = await pool.connect();
  let code;
  try {
    await client.query('BEGIN');
    const request = await client.query(
      `SELECT phone_e164
         FROM telegram_auth_requests
        WHERE token_hash = $1 AND expires_at > now() AND consumed_at IS NULL
        FOR UPDATE`,
      [tokenHash]
    );
    if (!request.rowCount) {
      await client.query('COMMIT');
      return false;
    }

    code = String(randomInt(100000, 1000000));
    const salt = randomBytes(16).toString('hex');
    const codeHash = scryptSync(code, salt, 64).toString('hex');
    await client.query(
      `INSERT INTO phone_verification_challenges
         (phone_e164, code_salt, code_hash, expires_at, attempts, last_sent_at)
       VALUES ($1, $2, $3, now() + interval '5 minutes', 0, now())
       ON CONFLICT (phone_e164) DO UPDATE
         SET code_salt = EXCLUDED.code_salt,
             code_hash = EXCLUDED.code_hash,
             expires_at = EXCLUDED.expires_at,
             attempts = 0,
             last_sent_at = now()`,
      [request.rows[0].phone_e164, salt, codeHash]
    );
    await client.query(
      'UPDATE telegram_auth_requests SET consumed_at = now() WHERE token_hash = $1',
      [tokenHash]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  await sendMessage(chatId, `Код подтверждения для входа: ${code}\nОн действует 5 минут.`);
  return true;
}

async function handleUpdate(update) {
  const message = update.message;
  if (!message?.text || !message.chat?.id) return;

  const match = message.text.trim().match(/^\/start(?:@\w+)?(?:\s+([a-f0-9]{64}))?$/i);
  if (!match) {
    await sendMessage(message.chat.id, 'Откройте Telegram по ссылке из формы входа на сайте, чтобы получить код.');
    return;
  }
  if (!match[1]) {
    await sendMessage(message.chat.id, 'Чтобы получить код, сначала запросите его на сайте и откройте ссылку на этого бота.');
    return;
  }

  const issued = await issueCodeForRequest(match[1], message.chat.id);
  if (!issued) {
    await sendMessage(message.chat.id, 'Ссылка недействительна или устарела. Запросите новый код на сайте.');
  }
}

async function main() {
  console.info('[telegram-bot] Polling started');
  let offset = 0;
  while (true) {
    try {
      const updates = await telegramRequest('getUpdates', {
        offset,
        timeout: 25,
        allowed_updates: ['message']
      });
      for (const update of updates) {
        try {
          await handleUpdate(update);
        } catch (error) {
          console.error('[telegram-bot] update failed', error.code || error.name);
        }
        offset = update.update_id + 1;
      }
    } catch (error) {
      console.error('[telegram-bot] polling failed', error.code || error.name);
      await delay(3000);
    }
  }
}

main().catch(async error => {
  console.error('[telegram-bot] failed to start', error.code || error.name);
  await pool.end();
  process.exitCode = 1;
});
