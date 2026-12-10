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
  if (!['GET', 'POST'].includes(req.method)) return methodNotAllowed(res, ['GET', 'POST']);
  try {
    const user = await requireUser(req);
    if (user.role !== 'user') throw new ApiError(403, 'Совместные подборки доступны туристам');
    if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');
    if (req.method === 'GET') {
      const boards = isSQLiteMode()
        ? localDb.listTripBoards(user)
        : await tripBoards.listBoards(getPool(), user);
      return res.status(200).json({ boards });
    }

    ensureSameOrigin(req);
    if (isSQLiteMode()) localDb.checkAuthRateLimit(`trip-board-create:${user.id}`, 5, 300);
    else await checkRateLimit(getPool(), `trip-board-create:${user.id}`, 5, 300);
    const input = tripBoards.createTripBoardSchema.parse(requireJsonBody(req));
    const board = isSQLiteMode()
      ? localDb.createTripBoard({
        id: randomUUID(),
        memberId: randomUUID(),
        owner: user,
        ...input
      })
      : await tripBoards.createBoard(getPool(), user, input);
    return res.status(201).json({ board });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Укажите название подборки и корректный бюджет' });
    return handleApiError(res, error);
  }
}
