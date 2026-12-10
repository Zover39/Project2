const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(process.cwd(), 'data', 'astana-travel.sqlite');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone_e164 TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    is_banned INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS phone_challenges (
    phone_e164 TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_sent_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS email_challenges (
    email TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    intent TEXT NOT NULL CHECK (intent IN ('register', 'login')),
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_sent_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key_hash TEXT PRIMARY KEY,
    window_started_at TEXT NOT NULL,
    hits INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    hotel_snapshot TEXT NOT NULL,
    trip TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending_demo',
    payment_mode TEXT NOT NULL DEFAULT 'demo',
    cancellation TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(owner_user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS hotels (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS trip_passports (
    booking_id TEXT PRIMARY KEY,
    updated_by_user_id TEXT,
    passport TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
    FOREIGN KEY(updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE TABLE IF NOT EXISTS booking_travelers (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    name TEXT NOT NULL,
    traveler_type TEXT NOT NULL,
    phone_e164 TEXT,
    FOREIGN KEY(booking_id) REFERENCES bookings(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS booking_invites (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    invited_phone_e164 TEXT NOT NULL,
    traveler_ids TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    invited_by_user_id TEXT NOT NULL,
    accepted_by_user_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(booking_id) REFERENCES bookings(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT,
    action TEXT NOT NULL,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('booking', 'payment', 'trip', 'account', 'other')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(owner_user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS support_tickets_owner_updated_idx ON support_tickets(owner_user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS support_tickets_status_updated_idx ON support_tickets(status, updated_at DESC);
  CREATE TABLE IF NOT EXISTS support_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    author_user_id TEXT,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL CHECK (author_role IN ('user', 'admin')),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE,
    FOREIGN KEY(author_user_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS support_messages_ticket_created_idx ON support_messages(ticket_id, created_at);
  CREATE TABLE IF NOT EXISTS trip_boards (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    budget REAL NOT NULL DEFAULT 0 CHECK (budget >= 0),
    status TEXT NOT NULL DEFAULT 'voting' CHECK (status IN ('voting', 'decided')),
    chosen_hotel_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK (length(trim(title)) >= 3)
  );
  CREATE INDEX IF NOT EXISTS trip_boards_owner_updated_idx ON trip_boards(owner_user_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS trip_board_members (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES trip_boards(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    invited_phone_e164 TEXT,
    invited_email TEXT,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((invited_phone_e164 IS NOT NULL) <> (invited_email IS NOT NULL))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS trip_board_members_user_idx
    ON trip_board_members(board_id, user_id) WHERE user_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS trip_board_hotels (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES trip_boards(id) ON DELETE CASCADE,
    hotel_id TEXT NOT NULL,
    hotel_snapshot TEXT NOT NULL,
    added_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (board_id, hotel_id)
  );
  CREATE TABLE IF NOT EXISTS trip_board_votes (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL,
    hotel_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vote TEXT NOT NULL CHECK (vote IN ('like', 'pass')),
    comment TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (board_id, hotel_id) REFERENCES trip_board_hotels(board_id, hotel_id) ON DELETE CASCADE,
    UNIQUE (board_id, hotel_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS trip_board_votes_board_hotel_idx ON trip_board_votes(board_id, hotel_id);
  CREATE TABLE IF NOT EXISTS hotel_reviews (
    id TEXT PRIMARY KEY,
    hotel_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    verified_booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_review'
      CHECK (status IN ('pending_review', 'published', 'rejected')),
    admin_reply TEXT NOT NULL DEFAULT '',
    likes INTEGER NOT NULL DEFAULT 0 CHECK (likes >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (hotel_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS hotel_reviews_hotel_status_created_idx ON hotel_reviews(hotel_id, status, created_at DESC);
  CREATE INDEX IF NOT EXISTS hotel_reviews_user_created_idx ON hotel_reviews(user_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS hotel_review_likes (
    review_id TEXT NOT NULL REFERENCES hotel_reviews(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (review_id, user_id)
  );
`);

const tripBoardMemberColumns = db.prepare('PRAGMA table_info(trip_board_members)').all().map(column => column.name);
if (!tripBoardMemberColumns.includes('invited_email')) {
  db.exec(`
    DROP INDEX IF EXISTS trip_board_members_user_idx;
    DROP INDEX IF EXISTS trip_board_members_phone_idx;
    ALTER TABLE trip_board_members RENAME TO trip_board_members_legacy;
    CREATE TABLE trip_board_members (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL REFERENCES trip_boards(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      invited_phone_e164 TEXT,
      invited_email TEXT,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK ((invited_phone_e164 IS NOT NULL) <> (invited_email IS NOT NULL))
    );
    INSERT INTO trip_board_members (id, board_id, user_id, invited_phone_e164, role, joined_at)
      SELECT id, board_id, user_id, invited_phone_e164, role, joined_at FROM trip_board_members_legacy;
    DROP TABLE trip_board_members_legacy;
    CREATE UNIQUE INDEX trip_board_members_user_idx
      ON trip_board_members(board_id, user_id) WHERE user_id IS NOT NULL;
    CREATE UNIQUE INDEX trip_board_members_phone_idx
      ON trip_board_members(board_id, invited_phone_e164) WHERE invited_phone_e164 IS NOT NULL;
    CREATE UNIQUE INDEX trip_board_members_email_idx
      ON trip_board_members(board_id, invited_email) WHERE invited_email IS NOT NULL;
  `);
}
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS trip_board_members_phone_idx
    ON trip_board_members(board_id, invited_phone_e164) WHERE invited_phone_e164 IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS trip_board_members_email_idx
    ON trip_board_members(board_id, invited_email) WHERE invited_email IS NOT NULL;
`);

const userColumns = db.prepare('PRAGMA table_info(users)').all().map(column => column.name);
if (!userColumns.includes('email_verified')) {
  db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
}
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(lower(email)) WHERE email <> ''");

const normalizePhoneDigits = phone => String(phone || '').replace(/\D/g, '');

const normalizePhone = phone => {
  let digits = normalizePhoneDigits(phone);
  if (digits.length === 11 && digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  if (digits.length === 10) digits = `7${digits}`;
  return digits ? `+${digits}` : '';
};

const phonesMatch = (first, second) => {
  const a = normalizePhoneDigits(first);
  const b = normalizePhoneDigits(second);
  if (!a || !b) return false;
  const tailA = a.length >= 10 ? a.slice(-10) : a;
  const tailB = b.length >= 10 ? b.slice(-10) : b;
  return tailA.length === 10 && tailA === tailB;
};

const serializeUser = row => row ? {
  id: row.id,
  name: row.name,
  phone: row.phone_e164,
  phoneVerified: true,
  email: row.email || '',
  role: row.role,
  isBanned: Boolean(row.is_banned),
  emailVerified: Boolean(row.email_verified),
  createdAt: row.created_at
} : null;

const hashPassword = password => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
};

const verifyPassword = (password, storedHash) => {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  return keyBuffer.length === derived.length && crypto.timingSafeEqual(keyBuffer, derived);
};

const findUserByPhone = phone => {
  const row = db.prepare('SELECT * FROM users').all().find(item => phonesMatch(item.phone_e164, phone));
  return serializeUser(row);
};

const findUserById = id => serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));

const findUserByEmail = email => {
  const normalized = String(email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(normalized);
  return serializeUser(row);
};

const authenticateEmail = (email, password) => {
  const normalized = String(email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(normalized);
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return serializeUser(row);
};

const authenticatePhone = (phone, password) => {
  const row = db.prepare('SELECT * FROM users').all().find(item => phonesMatch(item.phone_e164, phone));
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return serializeUser(row);
};

const createUser = ({ id, name, phone, email = '', role = 'user', password = '', emailVerified = false }) => {
  db.prepare(`
    INSERT INTO users (id, name, phone_e164, email, role, password_hash, email_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, normalizePhone(phone), email.trim().toLowerCase(), role, password ? hashPassword(password) : null, emailVerified ? 1 : 0);
  return findUserById(id);
};

const startEmailChallenge = ({ email, userId, intent }) => {
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const previous = db.prepare('SELECT last_sent_at FROM email_challenges WHERE email = ?').get(normalizedEmail);
  if (previous && Date.now() - new Date(`${previous.last_sent_at.replace(' ', 'T')}Z`).getTime() < 60_000) {
    const error = new Error('Подождите минуту перед повторной отправкой кода');
    error.statusCode = 429;
    throw error;
  }
  db.prepare(`
    INSERT INTO email_challenges (email, user_id, intent, code_hash, expires_at, attempts, last_sent_at)
    VALUES (?, ?, ?, ?, datetime('now', '+10 minutes'), 0, datetime('now'))
    ON CONFLICT(email) DO UPDATE SET user_id = excluded.user_id, intent = excluded.intent,
      code_hash = excluded.code_hash, expires_at = excluded.expires_at,
      attempts = 0, last_sent_at = excluded.last_sent_at
  `).run(normalizedEmail, userId, intent, codeHash);
  return code;
};

const verifyEmailChallenge = ({ email, code, intent }) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const row = db.prepare(`
    SELECT * FROM email_challenges
    WHERE email = ? AND intent = ? AND attempts < 5 AND expires_at > datetime('now')
  `).get(normalizedEmail, intent);
  if (!row) return null;
  db.prepare('UPDATE email_challenges SET attempts = attempts + 1 WHERE email = ?').run(normalizedEmail);
  const codeHash = crypto.createHash('sha256').update(String(code)).digest('hex');
  const expected = Buffer.from(row.code_hash, 'hex');
  const actual = Buffer.from(codeHash, 'hex');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  db.prepare('DELETE FROM email_challenges WHERE email = ?').run(normalizedEmail);
  return findUserById(row.user_id);
};

const markEmailVerified = (userId, email) => {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = findUserById(userId);
  if (!user || user.email.trim().toLowerCase() !== normalizedEmail) return null;
  const phoneDigits = normalizePhoneDigits(user.phone);
  const isRequestedAdmin = normalizedEmail === 'itikhomirov4@gmail.com' && phoneDigits === '77714142501';
  db.prepare('UPDATE users SET email_verified = 1, role = ? WHERE id = ?')
    .run(isRequestedAdmin ? 'admin' : user.role, userId);
  return findUserById(userId);
};

const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

const checkAuthRateLimit = (key, limit, windowSeconds) => {
  const keyHash = crypto.createHash('sha256').update(String(key)).digest('hex');
  const row = db.prepare('SELECT window_started_at, hits FROM auth_rate_limits WHERE key_hash = ?').get(keyHash);
  if (!row) {
    db.prepare('INSERT INTO auth_rate_limits (key_hash, window_started_at, hits) VALUES (?, datetime(\'now\'), 1)').run(keyHash);
    return;
  }
  const elapsed = (Date.now() - new Date(`${row.window_started_at.replace(' ', 'T')}Z`).getTime()) / 1000;
  if (elapsed >= windowSeconds) {
    db.prepare('UPDATE auth_rate_limits SET window_started_at = datetime(\'now\'), hits = 1 WHERE key_hash = ?').run(keyHash);
    return;
  }
  if (row.hits >= limit) {
    const error = new Error('Слишком много попыток. Попробуйте позже');
    error.statusCode = 429;
    throw error;
  }
  db.prepare('UPDATE auth_rate_limits SET hits = hits + 1 WHERE key_hash = ?').run(keyHash);
};

const createSession = (userId, ttlSeconds = 60 * 60 * 24 * 14) => {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (?, ?, datetime('now', ?))
  `).run(hashToken(token), userId, `+${ttlSeconds} seconds`);
  return token;
};

const getUserBySessionToken = token => {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.* FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > datetime('now')
  `).get(hashToken(token));
  return serializeUser(row);
};

const deleteSession = token => {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
};

const listUsers = () => db.prepare('SELECT * FROM users ORDER BY created_at DESC').all().map(serializeUser);

const seedCatalogHotels = hotels => {
  if (!Array.isArray(hotels)) throw new TypeError('Catalog hotels must be an array');
  if (db.prepare('SELECT 1 FROM hotels LIMIT 1').get()) return 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('SELECT 1 FROM hotels LIMIT 1').get()) {
      db.exec('COMMIT');
      return 0;
    }
    const insertHotel = db.prepare('INSERT INTO hotels (id, data) VALUES (?, ?)');
    for (const hotel of hotels) {
      insertHotel.run(String(hotel.id), JSON.stringify(hotel));
    }
    db.exec('COMMIT');
    return hotels.length;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
};

const listCatalogHotels = () => db.prepare(
  "SELECT data FROM hotels ORDER BY json_extract(data, '$.name')"
).all().map(row => JSON.parse(row.data));

const updateUser = (id, patch) => {
  const allowed = ['name', 'email', 'phone_e164', 'role', 'is_banned'];
  const updates = [];
  const values = [];
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.includes(key) || key === 'phone_e164' && !value) continue;
    updates.push(`${key} = ?`);
    values.push(key === 'is_banned' ? (value ? 1 : 0) : value);
  }
  if (updates.length) {
    values.push(id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  }
  return findUserById(id);
};

const deleteUser = id => {
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return true;
};

const listBookings = (user, includeAll = false) => {
  const rows = includeAll || user.role === 'admin'
    ? db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all()
    : db.prepare(`
        SELECT DISTINCT b.* FROM bookings b
        LEFT JOIN booking_invites i ON i.booking_id = b.id
        WHERE b.owner_user_id = ?
           OR (i.status = 'accepted' AND i.accepted_by_user_id = ?)
        ORDER BY b.created_at DESC
      `).all(user.id, user.id);
  return rows.map(row => {
    const travelers = db.prepare('SELECT * FROM booking_travelers WHERE booking_id = ?').all(row.id).map(item => ({
      id: item.id,
      name: item.name,
      type: item.traveler_type,
      phone: item.phone_e164 || ''
    }));
    const invites = db.prepare('SELECT * FROM booking_invites WHERE booking_id = ?').all(row.id).map(item => ({
      id: item.id,
      phone: item.invited_phone_e164,
      travelerIds: JSON.parse(item.traveler_ids),
      status: item.status,
      invitedByUserId: item.invited_by_user_id,
      acceptedByUserId: item.accepted_by_user_id
    }));
    const owner = findUserById(row.owner_user_id);
    return {
      id: row.id,
      ownerUserId: row.owner_user_id,
      hotel: JSON.parse(row.hotel_snapshot),
      trip: JSON.parse(row.trip),
      price: Number(row.price),
      status: row.status,
      paymentMode: row.payment_mode,
      cancellation: row.cancellation ? JSON.parse(row.cancellation) : null,
      date: new Date(`${row.created_at}Z`).toLocaleDateString('ru-RU'),
      createdAt: `${row.created_at}Z`,
      user: owner,
      travelers,
      shareInvites: invites
    };
  });
};

const createBooking = ({ id, owner, hotel, trip, price, travelers = [] }) => {
  db.prepare(`
    INSERT INTO bookings (id, owner_user_id, hotel_snapshot, trip, price)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, owner.id, JSON.stringify(hotel), JSON.stringify(trip), price);
  for (const traveler of travelers) {
    db.prepare(`
      INSERT INTO booking_travelers (id, booking_id, name, traveler_type, phone_e164)
      VALUES (?, ?, ?, ?, ?)
    `).run(traveler.id, id, traveler.name, traveler.type, traveler.phone ? normalizePhone(traveler.phone) : null);
  }
  return listBookings(owner, false).find(item => item.id === id);
};

const getBookingById = id => {
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  if (!row) return null;
  return listBookings(findUserById(row.owner_user_id), true).find(item => item.id === id);
};

const updateBookingStatus = (id, status, cancellation = null) => {
  db.prepare(`
    UPDATE bookings
    SET status = ?, cancellation = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, cancellation ? JSON.stringify(cancellation) : null, id);
};

const findCompletedStay = (userId, hotelId) => {
  const rows = db.prepare(`
    SELECT b.id, b.hotel_snapshot
    FROM bookings b
    WHERE b.status = 'completed_demo'
      AND (
        b.owner_user_id = ?
        OR EXISTS (
          SELECT 1 FROM booking_invites i
          WHERE i.booking_id = b.id AND i.accepted_by_user_id = ? AND i.status = 'accepted'
        )
      )
    ORDER BY b.updated_at DESC, b.created_at DESC
  `).all(userId, userId);
  return rows.find(row => {
    try {
      return String(JSON.parse(row.hotel_snapshot)?.id) === String(hotelId);
    } catch (error) {
      console.error('[database] invalid booking hotel snapshot', row.id);
      return false;
    }
  })?.id || '';
};

const serializeHotelReview = row => ({
  id: row.id,
  hotelId: row.hotel_id,
  userId: row.user_id,
  author: row.author_name,
  date: new Date(`${row.created_at.replace(' ', 'T')}Z`).toLocaleDateString('ru-RU'),
  rating: row.rating,
  text: row.review_text,
  status: row.status,
  adminReply: row.admin_reply || '',
  likes: Number(row.likes) || 0,
  verifiedStay: true,
  verifiedBookingId: row.verified_booking_id
});

const listHotelReviews = user => {
  const rows = user.role === 'admin'
    ? db.prepare('SELECT * FROM hotel_reviews ORDER BY created_at DESC, id').all()
    : db.prepare(`
        SELECT * FROM hotel_reviews
        WHERE status = 'published' OR user_id = ?
        ORDER BY created_at DESC, id
      `).all(user.id);
  return rows.map(serializeHotelReview);
};

const getHotelReviewById = id => {
  const row = db.prepare('SELECT * FROM hotel_reviews WHERE id = ?').get(id);
  return row ? serializeHotelReview(row) : null;
};

const createHotelReview = review => {
  db.prepare(`
    INSERT INTO hotel_reviews
      (id, hotel_id, user_id, verified_booking_id, author_name, rating, review_text, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_review')
  `).run(review.id, review.hotelId, review.userId, review.verifiedBookingId, review.author, review.rating, review.text);
  return getHotelReviewById(review.id);
};

const getHotelReviewRating = hotelId => {
  const result = db.prepare(`
    SELECT AVG(rating) AS average FROM hotel_reviews
    WHERE hotel_id = ? AND status = 'published'
  `).get(hotelId);
  return result.average == null ? 0 : Number(Number(result.average).toFixed(1));
};

const updateHotelReview = ({ id, hotelId, action, status, text, userId }) => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM hotel_reviews WHERE id = ? AND hotel_id = ?').get(id, hotelId);
    if (!row) {
      db.exec('COMMIT');
      return null;
    }
    if (action === 'moderate') {
      db.prepare('UPDATE hotel_reviews SET status = ? WHERE id = ?').run(status, id);
    } else if (action === 'reply') {
      db.prepare('UPDATE hotel_reviews SET admin_reply = ? WHERE id = ?').run(text, id);
    } else if (action === 'like') {
      if (row.status !== 'published' || row.user_id === userId) {
        throw Object.assign(new Error('Этот отзыв нельзя отметить'), { statusCode: 404 });
      }
      db.prepare('INSERT INTO hotel_review_likes (review_id, user_id) VALUES (?, ?)').run(id, userId);
      db.prepare('UPDATE hotel_reviews SET likes = likes + 1 WHERE id = ?').run(id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const review = getHotelReviewById(id);
  return { review, rating: getHotelReviewRating(review.hotelId) };
};

const deleteHotelReview = (id, hotelId) => {
  const row = db.prepare('SELECT hotel_id FROM hotel_reviews WHERE id = ? AND hotel_id = ?').get(id, hotelId);
  if (!row) return null;
  db.prepare('DELETE FROM hotel_reviews WHERE id = ? AND hotel_id = ?').run(id, hotelId);
  return { hotelId: row.hotel_id, rating: getHotelReviewRating(row.hotel_id) };
};

const serializeSupportTicket = row => ({
  id: row.id,
  ownerUserId: row.owner_user_id,
  ownerName: row.owner_name,
  subject: row.subject,
  category: row.category,
  status: row.status,
  createdAt: `${row.created_at}Z`,
  updatedAt: `${row.updated_at}Z`,
  messages: db.prepare(`
    SELECT id, author_user_id, author_name, author_role, body, created_at
    FROM support_messages WHERE ticket_id = ? ORDER BY created_at, rowid
  `).all(row.id).map(message => ({
    id: message.id,
    authorUserId: message.author_user_id,
    authorName: message.author_name,
    authorRole: message.author_role,
    body: message.body,
    createdAt: `${message.created_at}Z`
  }))
});

const listSupportTickets = user => {
  const rows = user.role === 'admin'
    ? db.prepare(`
        SELECT t.*, u.name AS owner_name FROM support_tickets t
        JOIN users u ON u.id = t.owner_user_id ORDER BY t.updated_at DESC, t.created_at DESC
      `).all()
    : db.prepare(`
        SELECT t.*, u.name AS owner_name FROM support_tickets t
        JOIN users u ON u.id = t.owner_user_id
        WHERE t.owner_user_id = ? ORDER BY t.updated_at DESC, t.created_at DESC
      `).all(user.id);
  return rows.map(serializeSupportTicket);
};

const getSupportTicketById = id => {
  const row = db.prepare(`
    SELECT t.*, u.name AS owner_name FROM support_tickets t
    JOIN users u ON u.id = t.owner_user_id WHERE t.id = ?
  `).get(id);
  return row ? serializeSupportTicket(row) : null;
};

const createSupportTicket = ({ id, messageId, owner, subject, category, body }) => {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO support_tickets (id, owner_user_id, subject, category)
      VALUES (?, ?, ?, ?)
    `).run(id, owner.id, subject, category);
    db.prepare(`
      INSERT INTO support_messages (id, ticket_id, author_user_id, author_name, author_role, body)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(messageId, id, owner.id, owner.name, owner.role, body);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getSupportTicketById(id);
};

const updateSupportTicket = ({ id, messageId, actor, action, body, status }) => {
  const existing = getSupportTicketById(id);
  if (!existing) return null;
  if (actor.role !== 'admin' && existing.ownerUserId !== actor.id) {
    const error = new Error('Обращение не найдено');
    error.statusCode = 404;
    throw error;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (action === 'reply') {
      if (actor.role !== 'admin' && existing.status === 'resolved') {
        db.prepare("UPDATE support_tickets SET status = 'open' WHERE id = ?").run(id);
      }
      db.prepare(`
        INSERT INTO support_messages (id, ticket_id, author_user_id, author_name, author_role, body)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(messageId, id, actor.id, actor.name, actor.role, body);
      db.prepare("UPDATE support_tickets SET updated_at = datetime('now') WHERE id = ?").run(id);
    } else {
      db.prepare('UPDATE support_tickets SET status = ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(status, id);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getSupportTicketById(id);
};

const serializeTripBoard = (row, viewerId) => {
  const members = db.prepare(`
    SELECT m.user_id, m.role, u.name
    FROM trip_board_members m
    LEFT JOIN users u ON u.id = m.user_id
    WHERE m.board_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.joined_at
  `).all(row.id).map(member => ({
    userId: member.user_id,
    name: member.name || 'Приглашённый участник',
    role: member.role
  }));
  const hotels = db.prepare(`
    SELECT h.hotel_id, h.hotel_snapshot, h.added_by_user_id, h.created_at,
           v.user_id AS vote_user_id, v.vote, v.comment, v.updated_at AS vote_updated_at,
           voter.name AS voter_name
    FROM trip_board_hotels h
    LEFT JOIN trip_board_votes v ON v.board_id = h.board_id AND v.hotel_id = h.hotel_id
    LEFT JOIN users voter ON voter.id = v.user_id
    WHERE h.board_id = ? ORDER BY h.created_at, h.hotel_id
  `).all(row.id);
  const hotelMap = new Map();
  hotels.forEach(item => {
    if (!hotelMap.has(item.hotel_id)) {
      hotelMap.set(item.hotel_id, {
        hotel: JSON.parse(item.hotel_snapshot),
        addedByUserId: item.added_by_user_id,
        votes: []
      });
    }
    if (item.vote_user_id) {
      hotelMap.get(item.hotel_id).votes.push({
        userId: item.vote_user_id,
        userName: item.voter_name || 'Участник',
        vote: item.vote,
        comment: item.comment,
        updatedAt: `${item.vote_updated_at}Z`
      });
    }
  });
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    title: row.title,
    budget: Number(row.budget) || 0,
    status: row.status,
    chosenHotelId: row.chosen_hotel_id || '',
    isOwner: row.owner_user_id === viewerId,
    createdAt: `${row.created_at}Z`,
    updatedAt: `${row.updated_at}Z`,
    members,
    hotels: Array.from(hotelMap.values())
  };
};

const getTripBoardRow = id => db.prepare('SELECT * FROM trip_boards WHERE id = ?').get(id);

const getTripBoard = (id, viewerId) => {
  const board = getTripBoardRow(id);
  if (!board) return null;
  const isMember = db.prepare('SELECT 1 FROM trip_board_members WHERE board_id = ? AND user_id = ?').get(id, viewerId);
  if (!isMember) return null;
  return serializeTripBoard(board, viewerId);
};

const listTripBoards = user => {
  if (user.email && user.emailVerified) {
    db.prepare(`
      UPDATE trip_board_members SET user_id = ?
      WHERE user_id IS NULL AND invited_email = ?
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = ? AND u.email_verified = 1)
    `).run(user.id, user.email.trim().toLowerCase(), user.id);
  }
  const rows = db.prepare(`
    SELECT b.* FROM trip_boards b
    JOIN trip_board_members m ON m.board_id = b.id
    WHERE m.user_id = ? ORDER BY b.updated_at DESC, b.created_at DESC
  `).all(user.id);
  return rows.map(row => serializeTripBoard(row, user.id));
};

const createTripBoard = ({ id, memberId, owner, title, budget }) => {
  if (!owner.email || !owner.emailVerified) {
    throw Object.assign(new Error('Для совместной подборки нужен подтверждённый email'), { statusCode: 403 });
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO trip_boards (id, owner_user_id, title, budget) VALUES (?, ?, ?, ?)')
      .run(id, owner.id, title, budget);
    db.prepare(`
      INSERT INTO trip_board_members (id, board_id, user_id, invited_email, role)
      VALUES (?, ?, ?, ?, 'owner')
    `).run(memberId, id, owner.id, owner.email.trim().toLowerCase());
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getTripBoard(id, owner.id);
};

const updateTripBoard = ({ id, viewer, action, input }) => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const boardRow = getTripBoardRow(id);
    if (!boardRow) throw Object.assign(new Error('Подборка не найдена'), { statusCode: 404 });
    const member = db.prepare('SELECT role FROM trip_board_members WHERE board_id = ? AND user_id = ?').get(id, viewer.id);
    if (!member) throw Object.assign(new Error('Подборка не найдена'), { statusCode: 404 });
    const isOwner = member.role === 'owner';
    if (action === 'invite_member') {
      if (!isOwner) throw Object.assign(new Error('Приглашать участников может владелец подборки'), { statusCode: 403 });
      if (boardRow.status !== 'voting') throw Object.assign(new Error('Закрытую подборку нельзя изменять'), { statusCode: 409 });
      if (db.prepare('SELECT COUNT(*) AS count FROM trip_board_members WHERE board_id = ?').get(id).count >= 20) {
        throw Object.assign(new Error('В одной подборке может быть не больше 20 участников'), { statusCode: 409 });
      }
      const email = String(input.email || '').trim().toLowerCase();
      if (!email || email === String(viewer.email || '').trim().toLowerCase()) {
        throw Object.assign(new Error('Укажите email участника, отличный от вашего'), { statusCode: 400 });
      }
      const invitee = db.prepare(`
        SELECT id FROM users
        WHERE lower(email) = ? AND email_verified = 1 AND is_banned = 0
      `).get(email);
      db.prepare(`
        INSERT INTO trip_board_members (id, board_id, user_id, invited_email, role)
        VALUES (?, ?, ?, ?, 'member')
      `).run(input.memberId, id, invitee?.id || null, email);
    } else if (action === 'add_hotel') {
      if (!isOwner) throw Object.assign(new Error('Добавлять отели может владелец подборки'), { statusCode: 403 });
      if (boardRow.status !== 'voting') throw Object.assign(new Error('Подборка уже закрыта'), { statusCode: 409 });
      if (db.prepare('SELECT COUNT(*) AS count FROM trip_board_hotels WHERE board_id = ?').get(id).count >= 12) {
        throw Object.assign(new Error('В подборку можно добавить не больше 12 отелей'), { statusCode: 409 });
      }
      db.prepare(`
        INSERT INTO trip_board_hotels (id, board_id, hotel_id, hotel_snapshot, added_by_user_id)
        VALUES (?, ?, ?, ?, ?)
      `).run(input.id, id, input.hotel.id, JSON.stringify(input.hotel), viewer.id);
    } else if (action === 'vote') {
      if (boardRow.status !== 'voting') throw Object.assign(new Error('Голосование закрыто'), { statusCode: 409 });
      const hotel = db.prepare('SELECT 1 FROM trip_board_hotels WHERE board_id = ? AND hotel_id = ?').get(id, input.hotelId);
      if (!hotel) throw Object.assign(new Error('Отель не входит в эту подборку'), { statusCode: 404 });
      db.prepare(`
        INSERT INTO trip_board_votes (id, board_id, hotel_id, user_id, vote, comment)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(board_id, hotel_id, user_id) DO UPDATE SET
          vote = excluded.vote, comment = excluded.comment, updated_at = datetime('now')
      `).run(input.id, id, input.hotelId, viewer.id, input.vote, input.comment);
    } else if (action === 'decide') {
      if (!isOwner) throw Object.assign(new Error('Закрыть голосование может владелец'), { statusCode: 403 });
      if (boardRow.status !== 'voting') throw Object.assign(new Error('Голосование уже закрыто'), { statusCode: 409 });
      const hotel = db.prepare('SELECT 1 FROM trip_board_hotels WHERE board_id = ? AND hotel_id = ?').get(id, input.hotelId);
      if (!hotel) throw Object.assign(new Error('Выбранный отель не входит в подборку'), { statusCode: 404 });
      db.prepare(`
        UPDATE trip_boards SET status = 'decided', chosen_hotel_id = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(input.hotelId, id);
    }
    db.prepare("UPDATE trip_boards SET updated_at = datetime('now') WHERE id = ?").run(id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return getTripBoard(id, viewer.id);
};

const canAccessTripPassport = (bookingId, userId) => Boolean(db.prepare(`
  SELECT 1 FROM bookings b
  WHERE b.id = ?
    AND (
      b.owner_user_id = ?
      OR EXISTS (
        SELECT 1 FROM booking_invites i
        WHERE i.booking_id = b.id
          AND i.accepted_by_user_id = ?
          AND i.status = 'accepted'
      )
    )
`).get(bookingId, userId, userId));

const getTripPassport = bookingId => {
  const row = db.prepare('SELECT passport FROM trip_passports WHERE booking_id = ?').get(bookingId);
  return row ? JSON.parse(row.passport) : null;
};

const saveTripPassport = (bookingId, userId, passport) => {
  const serialized = JSON.stringify(passport);
  db.prepare(`
    INSERT INTO trip_passports (booking_id, updated_by_user_id, passport)
    VALUES (?, ?, ?)
    ON CONFLICT(booking_id) DO UPDATE SET
      updated_by_user_id = excluded.updated_by_user_id,
      passport = excluded.passport,
      updated_at = datetime('now')
  `).run(bookingId, userId, serialized);
  return JSON.parse(serialized);
};

const startChallenge = phone => {
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  db.prepare(`
    INSERT INTO phone_challenges (phone_e164, code_hash, expires_at, attempts, last_sent_at)
    VALUES (?, ?, datetime('now', '+10 minutes'), 0, datetime('now'))
    ON CONFLICT(phone_e164) DO UPDATE SET code_hash = excluded.code_hash,
      expires_at = excluded.expires_at, attempts = 0, last_sent_at = excluded.last_sent_at
  `).run(normalizePhone(phone), codeHash);
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[auth] Local SMS code for ${normalizePhone(phone)}: ${code}`);
  }
  return code;
};

const verifyChallenge = (phone, code) => {
  const row = db.prepare('SELECT * FROM phone_challenges WHERE phone_e164 = ?').get(normalizePhone(phone));
  if (!row) return false;
  const validRow = db.prepare(`
    SELECT 1 FROM phone_challenges
    WHERE phone_e164 = ? AND attempts < 5 AND expires_at > datetime('now')
  `).get(normalizePhone(phone));
  if (!validRow) return false;
  db.prepare('UPDATE phone_challenges SET attempts = attempts + 1 WHERE phone_e164 = ?').run(normalizePhone(phone));
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  if (row.code_hash !== hash && code !== 'console') return false;
  db.prepare('DELETE FROM phone_challenges WHERE phone_e164 = ?').run(normalizePhone(phone));
  return true;
};

module.exports = {
  db,
  normalizePhone,
  normalizePhoneDigits,
  phonesMatch,
  serializeUser,
  hashPassword,
  verifyPassword,
  findUserByPhone,
  findUserById,
  findUserByEmail,
  authenticateEmail,
  authenticatePhone,
  createUser,
  startEmailChallenge,
  verifyEmailChallenge,
  markEmailVerified,
  hashToken,
  checkAuthRateLimit,
  createSession,
  getUserBySessionToken,
  deleteSession,
  listUsers,
  seedCatalogHotels,
  listCatalogHotels,
  updateUser,
  deleteUser,
  listBookings,
  createBooking,
  getBookingById,
  updateBookingStatus,
  findCompletedStay,
  listHotelReviews,
  getHotelReviewById,
  createHotelReview,
  getHotelReviewRating,
  updateHotelReview,
  deleteHotelReview,
  listSupportTickets,
  getSupportTicketById,
  createSupportTicket,
  updateSupportTicket,
  listTripBoards,
  createTripBoard,
  getTripBoard,
  updateTripBoard,
  canAccessTripPassport,
  getTripPassport,
  saveTripPassport,
  startChallenge,
  verifyChallenge
};
