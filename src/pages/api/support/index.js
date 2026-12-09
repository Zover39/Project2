const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { getPool } = require('../../../server/db');
const { requireUser } = require('../../../server/auth');
const { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } = require('../../../server/http');
const { checkRateLimit } = require('../../../server/rate-limit');
const localDb = require('../../../server/local-db');
const support = require('../../../server/support');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return methodNotAllowed(res, ['GET', 'POST']);
  try {
    const user = await requireUser(req);
    if (req.method === 'GET') {
      const tickets = !process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite'
        ? localDb.listSupportTickets(user)
        : await support.listTickets(getPool(), user);
      return res.status(200).json({ tickets });
    }

    ensureSameOrigin(req);
    if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');
    const ticket = support.createTicketSchema.parse(requireJsonBody(req));
    if (!process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite') {
      localDb.checkAuthRateLimit(`support:${user.id}`, 5, 300);
      const created = localDb.createSupportTicket({
        ...ticket,
        id: randomUUID(),
        messageId: randomUUID(),
        owner: user
      });
      return res.status(201).json({ ticket: created });
    }
    const pool = getPool();
    await checkRateLimit(pool, `support:${user.id}`, 5, 300);
    const created = await support.createTicket(pool, user, ticket);
    return res.status(201).json({ ticket: created });
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте тему, категорию и текст обращения' });
    return handleApiError(res, error);
  }
}
