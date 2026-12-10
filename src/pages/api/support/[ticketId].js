const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireUser } = require('../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const localDb = require('../../../server/local-db');
const support = require('../../../server/support');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'PATCH') return methodNotAllowed(res, ['PATCH']);
  try {
    ensureSameOrigin(req);
    const user = await requireUser(req);
    const update = support.updateTicketSchema.parse(requireJsonBody(req));
    if (!process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite') {
      const existing = localDb.getSupportTicketById(req.query.ticketId);
      if (!existing) throw new ApiError(404, 'Обращение не найдено');
      if (user.role !== 'admin' && existing.ownerUserId !== user.id) {
        throw new ApiError(404, 'Обращение не найдено');
      }
      if (update.action === 'set_status' && user.role !== 'admin') {
        throw new ApiError(403, 'Изменять статус может только администратор');
      }
      const ticket = localDb.updateSupportTicket({
        id: existing.id,
        messageId: randomUUID(),
        actor: user,
        ...update
      });
      return res.status(200).json({ ticket });
    }
    if (!z.string().uuid().safeParse(req.query.ticketId).success) {
      throw new ApiError(400, 'Недопустимый номер обращения');
    }
    const ticket = await support.updateTicket(getPool(), user, req.query.ticketId, update);
    return res.status(200).json({ ticket });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Недопустимый ответ или статус обращения' });
    return handleApiError(res, error);
  }
}
