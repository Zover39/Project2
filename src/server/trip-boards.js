const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { ApiError } = require('./http');
const { sendNotificationEmail } = require('./email');

const createTripBoardSchema = z.object({
  title: z.string().trim().min(3).max(100),
  budget: z.number().finite().min(0).max(1000000000).default(0)
}).strict();

const hotelSnapshotSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String).pipe(z.string().min(1).max(100)),
  name: z.string().trim().min(1).max(160),
  country: z.string().max(100).default(''),
  city: z.string().max(100).default(''),
  stars: z.number().finite().min(0).max(5).default(0),
  rating: z.number().finite().min(0).max(5).default(0),
  price: z.number().finite().min(0).max(1000000000).default(0),
  meal: z.string().max(100).default(''),
  beach: z.string().max(100).default(''),
  image: z.string().max(1500).default('')
}).strict();

const updateTripBoardSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('invite_member'),
    phone: z.string().trim().min(8).max(30).optional(),
    email: z.string().trim().email().max(254).optional()
  }).strict().refine(input => Boolean(input.phone) !== Boolean(input.email), {
    message: 'Укажите только телефон или email участника'
  }),
  z.object({ action: z.literal('add_hotel'), hotel: hotelSnapshotSchema }).strict(),
  z.object({
    action: z.literal('vote'),
    hotelId: z.string().min(1).max(100),
    vote: z.enum(['like', 'pass']),
    comment: z.string().trim().max(280).default('')
  }).strict(),
  z.object({ action: z.literal('decide'), hotelId: z.string().min(1).max(100) }).strict()
]);

const normalizePhone = rawPhone => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  const normalized = digits.length === 11 && digits.startsWith('8')
    ? `7${digits.slice(1)}`
    : digits.length === 10
      ? `7${digits}`
      : digits;
  if (normalized.length < 10 || normalized.length > 15) {
    throw new ApiError(400, 'Укажите корректный номер телефона с кодом страны');
  }
  return `+${normalized}`;
};

const duplicateError = error => {
  if (error.code === '23505' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    throw new ApiError(409, 'Такой участник или отель уже добавлен');
  }
  throw error;
};

const serializeBoard = (row, viewer, members, hotelRows) => {
  const hotels = new Map();
  hotelRows.forEach(item => {
    if (!hotels.has(item.hotel_id)) {
      hotels.set(item.hotel_id, {
        hotel: item.hotel_snapshot,
        addedByUserId: item.added_by_user_id,
        votes: []
      });
    }
    if (item.vote_user_id) {
      hotels.get(item.hotel_id).votes.push({
        userId: item.vote_user_id,
        userName: item.voter_name || 'Участник',
        vote: item.vote,
        comment: item.comment,
        updatedAt: item.vote_updated_at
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
    isOwner: row.owner_user_id === viewer.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    members: members.map(member => ({
      userId: member.user_id,
      name: member.name || 'Приглашённый участник',
      role: member.role
    })),
    hotels: Array.from(hotels.values())
  };
};

async function getBoard(pool, boardId, viewer) {
  const boardResult = await pool.query(
    `SELECT b.* FROM trip_boards b
      JOIN trip_board_members m ON m.board_id = b.id AND m.user_id = $2
     WHERE b.id = $1`,
    [boardId, viewer.id]
  );
  if (!boardResult.rowCount) return null;
  const [membersResult, hotelsResult] = await Promise.all([
    pool.query(
      `SELECT m.user_id, m.role, u.name FROM trip_board_members m
        LEFT JOIN users u ON u.id = m.user_id
       WHERE m.board_id = $1
       ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.joined_at`,
      [boardId]
    ),
    pool.query(
      `SELECT h.hotel_id, h.hotel_snapshot, h.added_by_user_id,
              v.user_id AS vote_user_id, v.vote, v.comment, v.updated_at AS vote_updated_at,
              voter.name AS voter_name
         FROM trip_board_hotels h
         LEFT JOIN trip_board_votes v ON v.board_id = h.board_id AND v.hotel_id = h.hotel_id
         LEFT JOIN users voter ON voter.id = v.user_id
        WHERE h.board_id = $1
        ORDER BY h.created_at, h.hotel_id`,
      [boardId]
    )
  ]);
  const hotelRows = hotelsResult.rows.map(item => ({
    ...item,
    hotel_snapshot: typeof item.hotel_snapshot === 'string' ? JSON.parse(item.hotel_snapshot) : item.hotel_snapshot
  }));
  return serializeBoard(boardResult.rows[0], viewer, membersResult.rows, hotelRows);
}

async function listBoards(pool, viewer) {
  const viewerEmail = viewer.emailVerified && viewer.email ? viewer.email.trim().toLowerCase() : null;
  await pool.query(
    `UPDATE trip_board_members SET user_id = $1
      WHERE user_id IS NULL
        AND (
          invited_phone_e164 = $2
          OR ($3::text IS NOT NULL AND lower(invited_email) = $3)
        )`,
    [viewer.id, normalizePhone(viewer.phone), viewerEmail]
  );
  const result = await pool.query(
    `SELECT b.id FROM trip_boards b
      JOIN trip_board_members m ON m.board_id = b.id
     WHERE m.user_id = $1 ORDER BY b.updated_at DESC LIMIT 50`,
    [viewer.id]
  );
  const boards = await Promise.all(result.rows.map(row => getBoard(pool, row.id, viewer)));
  return boards.filter(Boolean);
}

async function createBoard(pool, viewer, input) {
  const boardId = randomUUID();
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query(
      'INSERT INTO trip_boards (id, owner_user_id, title, budget) VALUES ($1, $2, $3, $4)',
      [boardId, viewer.id, input.title, input.budget]
    );
    await client.query(
      `INSERT INTO trip_board_members (id, board_id, user_id, invited_phone_e164, role)
       VALUES ($1, $2, $3, $4, 'owner')`,
      [randomUUID(), boardId, viewer.id, normalizePhone(viewer.phone)]
    );
    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    duplicateError(error);
  } finally {
    client.release();
  }
  return getBoard(pool, boardId, viewer);
}

async function updateBoard(pool, boardId, viewer, input) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query(
      `SELECT b.*, m.role AS member_role FROM trip_boards b
        JOIN trip_board_members m ON m.board_id = b.id AND m.user_id = $2
       WHERE b.id = $1 FOR UPDATE OF b`,
      [boardId, viewer.id]
    );
    if (!result.rowCount) throw new ApiError(404, 'Подборка не найдена');
    const board = result.rows[0];
    const isOwner = board.member_role === 'owner';
    const ensureOpen = () => {
      if (board.status !== 'voting') throw new ApiError(409, 'Голосование уже закрыто');
    };

    if (input.action === 'invite_member') {
      if (!isOwner) throw new ApiError(403, 'Приглашать участников может владелец подборки');
      ensureOpen();
      const members = await client.query('SELECT COUNT(*)::int AS count FROM trip_board_members WHERE board_id = $1', [boardId]);
      if (members.rows[0].count >= 20) throw new ApiError(409, 'В одной подборке может быть не больше 20 участников');
      if (input.email) {
        const email = input.email.trim().toLowerCase();
        if (email === (viewer.email || '').trim().toLowerCase()) {
          throw new ApiError(409, 'Вы уже владелец этой подборки');
        }
        const invitedUser = await client.query(
          'SELECT id FROM users WHERE lower(email) = $1 AND is_banned = false',
          [email]
        );
        await client.query(
          `INSERT INTO trip_board_members (id, board_id, user_id, invited_email, role)
           VALUES ($1, $2, $3, $4, 'member')`,
          [randomUUID(), boardId, invitedUser.rows[0]?.id || null, email]
        );
        sendNotificationEmail(email, {
          subject: 'Приглашение в совместную подборку — Astana Travel',
          heading: `${viewer.name} приглашает вас выбрать отель вместе`,
          body: `Вас пригласили в совместную подборку «${board.title}». Войдите на сайт с этим email, чтобы проголосовать за отели.`
        }).catch(() => {});
      } else {
        const phone = normalizePhone(input.phone);
        if (phone === normalizePhone(viewer.phone)) throw new ApiError(409, 'Вы уже владелец этой подборки');
        const invitedUser = await client.query(
          'SELECT id FROM users WHERE phone_e164 = $1 AND is_banned = false',
          [phone]
        );
        await client.query(
          `INSERT INTO trip_board_members (id, board_id, user_id, invited_phone_e164, role)
           VALUES ($1, $2, $3, $4, 'member')`,
          [randomUUID(), boardId, invitedUser.rows[0]?.id || null, phone]
        );
      }
    } else if (input.action === 'add_hotel') {
      if (!isOwner) throw new ApiError(403, 'Добавлять отели может владелец подборки');
      ensureOpen();
      const hotelCount = await client.query('SELECT COUNT(*)::int AS count FROM trip_board_hotels WHERE board_id = $1', [boardId]);
      if (hotelCount.rows[0].count >= 12) throw new ApiError(409, 'В подборку можно добавить не больше 12 отелей');
      const hotel = hotelSnapshotSchema.parse(input.hotel);
      await client.query(
        `INSERT INTO trip_board_hotels (id, board_id, hotel_id, hotel_snapshot, added_by_user_id)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [randomUUID(), boardId, hotel.id, JSON.stringify(hotel), viewer.id]
      );
    } else if (input.action === 'vote') {
      ensureOpen();
      const hotel = await client.query(
        'SELECT 1 FROM trip_board_hotels WHERE board_id = $1 AND hotel_id = $2',
        [boardId, input.hotelId]
      );
      if (!hotel.rowCount) throw new ApiError(404, 'Отель не входит в эту подборку');
      await client.query(
        `INSERT INTO trip_board_votes (id, board_id, hotel_id, user_id, vote, comment)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (board_id, hotel_id, user_id) DO UPDATE SET
           vote = EXCLUDED.vote, comment = EXCLUDED.comment, updated_at = now()`,
        [randomUUID(), boardId, input.hotelId, viewer.id, input.vote, input.comment]
      );
    } else if (input.action === 'decide') {
      if (!isOwner) throw new ApiError(403, 'Закрыть голосование может владелец');
      ensureOpen();
      const hotel = await client.query(
        'SELECT 1 FROM trip_board_hotels WHERE board_id = $1 AND hotel_id = $2',
        [boardId, input.hotelId]
      );
      if (!hotel.rowCount) throw new ApiError(404, 'Выбранный отель не входит в подборку');
      await client.query(
        `UPDATE trip_boards SET status = 'decided', chosen_hotel_id = $2, updated_at = now()
          WHERE id = $1`,
        [boardId, input.hotelId]
      );
    }
    await client.query(
      'UPDATE trip_boards SET updated_at = now() WHERE id = $1',
      [boardId]
    );
    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    duplicateError(error);
  } finally {
    client.release();
  }
  return getBoard(pool, boardId, viewer);
}

module.exports = {
  createTripBoardSchema,
  updateTripBoardSchema,
  normalizePhone,
  listBoards,
  createBoard,
  getBoard,
  updateBoard
};
