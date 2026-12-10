const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireUser } = require('../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const { checkRateLimit } = require('../../../server/rate-limit');
const tripBoards = require('../../../server/trip-boards');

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
    await checkRateLimit(getPool(), `trip-board-update:${user.id}`, 60, 600);
    const input = tripBoards.updateTripBoardSchema.parse(requireJsonBody(req));
    const board = await tripBoards.updateBoard(getPool(), boardId.data, user, input);
    if (!board) throw new ApiError(404, 'Подборка не найдена');
    return res.status(200).json({ board });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте данные действия в подборке' });
    return handleApiError(res, error);
  }
}
