const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireUser } = require('../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const support = require('../../../server/support');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'PATCH') return methodNotAllowed(res, ['PATCH']);
  try {
    ensureSameOrigin(req);
    const user = await requireUser(req);
    const update = support.updateTicketSchema.parse(requireJsonBody(req));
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
