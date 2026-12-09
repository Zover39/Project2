const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireUser } = require('../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const { checkRateLimit } = require('../../../server/rate-limit');
const localDb = require('../../../server/local-db');
const tripBoards = require('../../../server/trip-boards');

const isSQLiteMode = () => !process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'PATCH') return methodNotAllowed(res, ['PATCH']);
  try {
    ensureSameOrigin(req);
    const user = await requireUser(req);
    if (user.role !== 'user') throw new ApiError(403, 'Совместные подборки доступны туристам');
    if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');
    const boardId = z.string().uuid().safeParse(req.query.boardId);
    if (!boardId.success) throw new ApiError(400, 'Недопустимый номер подборки');
    if (isSQLiteMode()) localDb.checkAuthRateLimit(`trip-board-update:${user.id}`, 60, 600);
    else await checkRateLimit(getPool(), `trip-board-update:${user.id}`, 60, 600);
    const input = tripBoards.updateTripBoardSchema.parse(requireJsonBody(req));
    if (input.action === 'invite_member' && (isSQLiteMode() ? !input.email : !input.phone)) {
      throw new ApiError(400, isSQLiteMode()
        ? 'В режиме SQLite приглашайте по подтверждённому email'
        : 'В режиме PostgreSQL приглашайте по подтверждённому телефону');
    }
    let board;
    if (isSQLiteMode()) {
      board = localDb.updateTripBoard({
        id: boardId.data,
        viewer: user,
        action: input.action,
        input: {
          ...input,
          id: randomUUID(),
          memberId: randomUUID()
        }
      });
    } else {
      board = await tripBoards.updateBoard(getPool(), boardId.data, user, input);
    }
    if (!board) throw new ApiError(404, 'Подборка не найдена');
    return res.status(200).json({ board });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте данные действия в подборке' });
    if (error?.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE') {
      return handleApiError(res, new ApiError(409, 'Такой участник или отель уже добавлен'));
    }
    return handleApiError(res, error);
  }
}
