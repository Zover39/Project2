require('dotenv').config({ path: '.env.local' });
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');

const sourcePath = path.join(process.cwd(), 'data', 'astana-travel.sqlite');
const optionalTables = new Set([
  'audit_events',
  'booking_invites',
  'booking_travelers',
  'bookings',
  'hotel_review_likes',
  'hotel_reviews',
  'hotels',
  'support_messages',
  'support_tickets',
  'trip_board_hotels',
  'trip_board_members',
  'trip_board_votes',
  'trip_boards',
  'trip_passports',
  'users'
]);

function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function readTable(db, table) {
  if (!optionalTables.has(table)) throw new Error(`Unsupported source table: ${table}`);
  const exists = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
  ).get(table);
  return exists ? db.prepare(`SELECT * FROM "${table}"`).all() : [];
}

async function insertRows(client, table, columns, rows, values) {
  let inserted = 0;
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
  for (const row of rows) {
    const result = await client.query(sql, values(row));
    inserted += result.rowCount;
  }
  return inserted;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  if (!fs.existsSync(sourcePath)) throw new Error(`SQLite source database not found: ${sourcePath}`);

  const source = new DatabaseSync(sourcePath, { readOnly: true });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const counts = {};
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    const sourceData = Object.fromEntries([...optionalTables].map(table => [table, readTable(source, table)]));
    const users = sourceData.users;
    const userIds = new Set(users.map(user => user.id));
    const bookingIds = new Set(sourceData.bookings.map(booking => booking.id));
    const hotelIds = new Set(sourceData.hotels.map(hotel => hotel.id));

    for (const booking of sourceData.bookings) {
      if (!userIds.has(booking.owner_user_id)) {
        throw new Error(`SQLite booking ${booking.id} references a missing user`);
      }
      if (!['pending_demo', 'confirmed_demo', 'completed_demo', 'cancelled_demo', 'rejected_demo'].includes(booking.status)) {
        throw new Error(`SQLite booking ${booking.id} has an unsupported status`);
      }
    }
    for (const hotel of sourceData.hotels) {
      parseJson(hotel.data);
    }

    await client.query('BEGIN');
    transactionOpen = true;

    counts.users = await insertRows(client, 'users', [
      'id', 'name', 'phone_e164', 'email', 'role', 'is_banned', 'password_hash',
      'email_verified', 'created_at'
    ], users, row => [
      row.id, row.name, row.phone_e164, row.email || null, row.role,
      Boolean(row.is_banned), row.password_hash || null, Boolean(row.email_verified),
      row.created_at
    ]);

    counts.hotels = await insertRows(client, 'hotels', [
      'id', 'data', 'created_at', 'updated_at'
    ], sourceData.hotels, row => [
      row.id, JSON.stringify(parseJson(row.data)), row.created_at, row.created_at
    ]);

    counts.bookings = await insertRows(client, 'bookings', [
      'id', 'owner_user_id', 'hotel_snapshot', 'trip', 'price', 'status',
      'payment_mode', 'cancellation', 'created_at', 'updated_at'
    ], sourceData.bookings, row => [
      row.id, row.owner_user_id, JSON.stringify(parseJson(row.hotel_snapshot)),
      JSON.stringify(parseJson(row.trip)), row.price, row.status,
      row.payment_mode || 'demo', row.cancellation ? JSON.stringify(parseJson(row.cancellation)) : null,
      row.created_at, row.updated_at
    ]);

    counts.booking_travelers = await insertRows(client, 'booking_travelers', [
      'id', 'booking_id', 'name', 'traveler_type', 'phone_e164'
    ], sourceData.booking_travelers, row => [
      row.id, row.booking_id, row.name, row.traveler_type, row.phone_e164 || null
    ]);

    counts.booking_invites = await insertRows(client, 'booking_invites', [
      'id', 'booking_id', 'invited_phone_e164', 'traveler_ids', 'status',
      'invited_by_user_id', 'accepted_by_user_id', 'created_at'
    ], sourceData.booking_invites, row => [
      row.id, row.booking_id, row.invited_phone_e164,
      parseJson(row.traveler_ids, []), row.status, row.invited_by_user_id,
      row.accepted_by_user_id || null, row.created_at
    ]);

    counts.booking_status_history = 0;
    for (const booking of sourceData.bookings) {
      const result = await client.query(
        `INSERT INTO booking_status_history (id, booking_id, status, changed_by_user_id, note, changed_at)
         SELECT gen_random_uuid(), $1, $2, $3, 'Импортировано из локальной базы', $4
          WHERE NOT EXISTS (SELECT 1 FROM booking_status_history WHERE booking_id = $1)`,
        [booking.id, booking.status, booking.owner_user_id, booking.created_at]
      );
      counts.booking_status_history += result.rowCount;
    }

    counts.booking_vouchers = 0;
    for (const booking of sourceData.bookings) {
      const hotel = parseJson(booking.hotel_snapshot, {});
      const voucherCode = `AT-${String(booking.id).replace(/-/g, '').toUpperCase()}`;
      const result = await client.query(
        `INSERT INTO booking_vouchers (id, booking_id, voucher_code, data, status, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3::jsonb, $4, $5)
         ON CONFLICT (booking_id) DO NOTHING`,
        [
          booking.id, voucherCode,
          JSON.stringify({ hotel, trip: parseJson(booking.trip, {}), price: booking.price }),
          booking.status === 'cancelled_demo' ? 'cancelled' : 'issued',
          booking.created_at
        ]
      );
      counts.booking_vouchers += result.rowCount;
    }

    counts.trip_passports = await insertRows(client, 'trip_passports', [
      'booking_id', 'updated_by_user_id', 'passport', 'updated_at'
    ], sourceData.trip_passports, row => [
      row.booking_id, row.updated_by_user_id || null,
      JSON.stringify(parseJson(row.passport, {})), row.updated_at
    ]);

    counts.hotel_reviews = await insertRows(client, 'hotel_reviews', [
      'id', 'hotel_id', 'user_id', 'verified_booking_id', 'author_name', 'rating',
      'review_text', 'status', 'admin_reply', 'created_at'
    ], sourceData.hotel_reviews, row => [
      row.id, row.hotel_id, row.user_id, row.verified_booking_id,
      row.author_name, row.rating, row.review_text, row.status,
      row.admin_reply || '', row.created_at
    ]);

    counts.hotel_review_likes = await insertRows(client, 'hotel_review_likes', [
      'review_id', 'user_id', 'created_at'
    ], sourceData.hotel_review_likes, row => [row.review_id, row.user_id, row.created_at]);

    counts.support_tickets = await insertRows(client, 'support_tickets', [
      'id', 'owner_user_id', 'subject', 'category', 'status', 'created_at', 'updated_at'
    ], sourceData.support_tickets, row => [
      row.id, row.owner_user_id, row.subject, row.category, row.status,
      row.created_at, row.updated_at
    ]);

    counts.support_messages = await insertRows(client, 'support_messages', [
      'id', 'ticket_id', 'author_user_id', 'author_name', 'author_role', 'body', 'created_at'
    ], sourceData.support_messages, row => [
      row.id, row.ticket_id, row.author_user_id || null, row.author_name,
      row.author_role, row.body, row.created_at
    ]);

    counts.trip_boards = await insertRows(client, 'trip_boards', [
      'id', 'owner_user_id', 'title', 'budget', 'status', 'chosen_hotel_id', 'created_at', 'updated_at'
    ], sourceData.trip_boards, row => [
      row.id, row.owner_user_id, row.title, row.budget, row.status,
      row.chosen_hotel_id || null, row.created_at, row.updated_at
    ]);

    counts.trip_board_members = await insertRows(client, 'trip_board_members', [
      'id', 'board_id', 'user_id', 'invited_phone_e164', 'invited_email', 'role', 'joined_at'
    ], sourceData.trip_board_members, row => [
      row.id, row.board_id, row.user_id || null, row.invited_phone_e164 || null,
      row.invited_email || null, row.role, row.joined_at
    ]);

    counts.trip_board_hotels = await insertRows(client, 'trip_board_hotels', [
      'id', 'board_id', 'hotel_id', 'hotel_snapshot', 'added_by_user_id', 'created_at'
    ], sourceData.trip_board_hotels, row => [
      row.id, row.board_id, row.hotel_id, JSON.stringify(parseJson(row.hotel_snapshot)),
      row.added_by_user_id, row.created_at
    ]);

    counts.trip_board_votes = await insertRows(client, 'trip_board_votes', [
      'id', 'board_id', 'hotel_id', 'user_id', 'vote', 'comment', 'updated_at'
    ], sourceData.trip_board_votes, row => [
      row.id, row.board_id, row.hotel_id, row.user_id, row.vote, row.comment || '', row.updated_at
    ]);

    counts.audit_events = await insertRows(client, 'audit_events', [
      'id', 'actor_user_id', 'action', 'subject_type', 'subject_id', 'details', 'created_at'
    ], sourceData.audit_events, row => [
      row.id, row.actor_user_id || null, row.action, row.subject_type,
      row.subject_id, JSON.stringify(parseJson(row.details, {})), row.created_at
    ]);

    const missingHotelsInSavedRecords = sourceData.trip_board_hotels
      .filter(row => !hotelIds.has(row.hotel_id)).length;
    if (missingHotelsInSavedRecords) {
      console.warn(`Found ${missingHotelsInSavedRecords} saved trip hotel snapshots without a current catalog row; snapshots are retained.`);
    }
    const missingBookingReferences = sourceData.trip_passports
      .filter(row => !bookingIds.has(row.booking_id)).length;
    if (missingBookingReferences) {
      throw new Error('SQLite contains trip passports for missing bookings');
    }

    await client.query('COMMIT');
    transactionOpen = false;
    console.info('SQLite data migration completed. Inserted rows:');
    for (const [table, count] of Object.entries(counts)) console.info(`  ${table}: ${count}`);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    source.close();
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error('[sqlite-to-postgres] failed', error.code || error.message);
  process.exitCode = 1;
});
