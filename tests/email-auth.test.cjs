const assert = require('node:assert/strict');
const test = require('node:test');

const { startEmailVerification, verifyEmailCode } = require('../src/server/email');
const { seedCatalog } = require('../src/server/catalog');
const { hashPassword, verifyPassword } = require('../src/server/password');

test('hashPassword and verifyPassword validate scrypt password hashes', () => {
  const hash = hashPassword('strong-pass-123');
  assert.equal(verifyPassword('strong-pass-123', hash), true);
  assert.equal(verifyPassword('wrong-pass-123', hash), false);
  assert.equal(verifyPassword('strong-pass-123', null), false);
});

test('startEmailVerification and verifyEmailCode enforce cooldown, code check, and attempt limit', async () => {
  const challenges = new Map();
  const prevEnv = { ...process.env };
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  process.env.NODE_ENV = 'test';

  let sentCode = '';
  const originalInfo = console.info;
  console.info = message => {
    const match = String(message).match(/(\d{6})$/);
    if (match) sentCode = match[1];
  };

  const client = {
    async query(sql, params = []) {
      if (sql.includes('FROM email_verification_challenges') && sql.includes('last_sent_at')) {
        const row = challenges.get(params[0]);
        return { rowCount: row && row.recent ? 1 : 0, rows: [] };
      }
      if (sql.startsWith('INSERT INTO email_verification_challenges')) {
        const [email, userId, intent, salt, hash] = params;
        challenges.set(email, {
          user_id: userId,
          intent,
          code_salt: salt,
          code_hash: hash,
          attempts: 0,
          recent: true
        });
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes('SELECT user_id, code_salt, code_hash, attempts')) {
        const [email, intent] = params;
        const row = challenges.get(email);
        if (!row || row.intent !== intent) return { rowCount: 0, rows: [] };
        return { rowCount: 1, rows: [row] };
      }
      if (sql.startsWith('UPDATE email_verification_challenges SET attempts')) {
        const row = challenges.get(params[0]);
        if (row) row.attempts += 1;
        return { rowCount: row ? 1 : 0, rows: [] };
      }
      if (sql.startsWith('DELETE FROM email_verification_challenges')) {
        challenges.delete(params[0]);
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    }
  };

  try {
    const started = await startEmailVerification(client, {
      email: 'User@Example.COM',
      userId: 'user-1',
      intent: 'login'
    });
    assert.equal(started.email, 'user@example.com');
    assert.equal(started.delivery, 'console');
    assert.match(sentCode, /^\d{6}$/);

    await assert.rejects(
      () => startEmailVerification(client, { email: 'user@example.com', userId: 'user-1', intent: 'login' }),
      error => error.statusCode === 429
    );

    const bad = await verifyEmailCode(client, { email: 'user@example.com', code: '000000', intent: 'login' });
    assert.equal(bad, null);
    assert.equal(challenges.get('user@example.com').attempts, 1);

    const ok = await verifyEmailCode(client, { email: 'User@Example.com', code: sentCode, intent: 'login' });
    assert.deepEqual(ok, { userId: 'user-1', email: 'user@example.com' });
    assert.equal(challenges.has('user@example.com'), false);

    const resetStarted = await startEmailVerification(client, {
      email: 'user@example.com',
      userId: 'user-1',
      intent: 'reset'
    });
    assert.equal(resetStarted.delivery, 'console');
    assert.equal(await verifyEmailCode(client, { email: 'user@example.com', code: sentCode, intent: 'login' }), null);
    const resetOk = await verifyEmailCode(client, { email: 'user@example.com', code: sentCode, intent: 'reset' });
    assert.deepEqual(resetOk, { userId: 'user-1', email: 'user@example.com' });
  } finally {
    console.info = originalInfo;
    process.env = prevEnv;
  }
});

test('seedCatalog inserts initial hotels and destinations only when empty', async () => {
  const hotels = new Map();
  let destinations = null;
  let released = false;

  const client = {
    async query(sql, params = []) {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT pg_advisory_xact_lock')) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.startsWith('SELECT count(*)::int AS count FROM hotels')) {
        return { rowCount: 1, rows: [{ count: hotels.size }] };
      }
      if (sql.startsWith('INSERT INTO hotels')) {
        if (hotels.has(params[0])) return { rowCount: 0, rows: [] };
        hotels.set(params[0], JSON.parse(params[1]));
        return { rowCount: 1, rows: [] };
      }
      if (sql.startsWith('INSERT INTO app_destinations')) {
        if (destinations) return { rowCount: 0, rows: [] };
        destinations = JSON.parse(params[0]);
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    release() {
      released = true;
    }
  };

  const pool = { async connect() { released = false; return client; } };
  const seedHotels = [{ id: 'h-1', name: 'Hotel 1', reviews: [] }];
  const seedDestinations = [{ name: 'ОАЭ', aliases: [], cities: [] }];

  const first = await seedCatalog(pool, seedHotels, seedDestinations);
  assert.deepEqual(first, { hotelsInserted: 1, destinationsInserted: 1 });
  assert.equal(released, true);
  assert.equal(hotels.get('h-1').status, 'published');

  const second = await seedCatalog(pool, [{ id: 'h-2', name: 'Hotel 2' }], [{ name: 'Турция', aliases: [], cities: [] }]);
  assert.deepEqual(second, { hotelsInserted: 0, destinationsInserted: 0 });
  assert.equal(hotels.size, 1);
  assert.equal(destinations.length, 1);
});
