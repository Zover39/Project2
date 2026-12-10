const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { ApiError } = require('./http');

const createTicketSchema = z.object({
  subject: z.string().trim().min(4).max(140),
  category: z.enum(['booking', 'payment', 'trip', 'account', 'other']),
  message: z.string().trim().min(5).max(2000)
});

const updateTicketSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reply'), message: z.string().trim().min(5).max(2000) }),
  z.object({ action: z.literal('set_status'), status: z.enum(['open', 'resolved']) })
]);

const serializeTicket = (row, messages) => ({
  id: row.id,
  ownerUserId: row.owner_user_id,
  ownerName: row.owner_name,
  subject: row.subject,
  category: row.category,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  messages: messages.map(message => ({
    id: message.id,
    authorUserId: message.author_user_id,
    authorName: message.author_name,
    authorRole: message.author_role,
    body: message.body,
    createdAt: message.created_at
  }))
});

async function getTicket(pool, ticketId) {
  const result = await pool.query(
    `SELECT t.*, u.name AS owner_name FROM support_tickets t
      JOIN users u ON u.id = t.owner_user_id WHERE t.id = $1`,
    [ticketId]
  );
  if (!result.rowCount) return null;
  const messages = await pool.query(
    `SELECT id, author_user_id, author_name, author_role, body, created_at
       FROM support_messages WHERE ticket_id = $1 ORDER BY created_at, id`,
    [ticketId]
  );
  return serializeTicket(result.rows[0], messages.rows);
}

async function listTickets(pool, user) {
  const result = user.role === 'admin'
    ? await pool.query(
        `SELECT t.*, u.name AS owner_name FROM support_tickets t
          JOIN users u ON u.id = t.owner_user_id
         ORDER BY t.updated_at DESC, t.created_at DESC LIMIT 100`
      )
    : await pool.query(
        `SELECT t.*, u.name AS owner_name FROM support_tickets t
          JOIN users u ON u.id = t.owner_user_id
         WHERE t.owner_user_id = $1
         ORDER BY t.updated_at DESC, t.created_at DESC LIMIT 100`,
        [user.id]
      );
  if (!result.rowCount) return [];
  const ticketIds = result.rows.map(row => row.id);
  const messages = await pool.query(
    `SELECT id, ticket_id, author_user_id, author_name, author_role, body, created_at
       FROM support_messages WHERE ticket_id = ANY($1::uuid[])
       ORDER BY created_at, id`,
    [ticketIds]
  );
  const messagesByTicket = new Map(ticketIds.map(id => [id, []]));
  messages.rows.forEach(message => messagesByTicket.get(message.ticket_id).push(message));
  return result.rows.map(row => serializeTicket(row, messagesByTicket.get(row.id)));
}

async function createTicket(pool, user, ticket) {
  const ticketId = randomUUID();
  const messageId = randomUUID();
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query(
      `INSERT INTO support_tickets (id, owner_user_id, subject, category)
       VALUES ($1, $2, $3, $4)`,
      [ticketId, user.id, ticket.subject, ticket.category]
    );
    await client.query(
      `INSERT INTO support_messages
        (id, ticket_id, author_user_id, author_name, author_role, body)
       VALUES ($1, $2, $3, $4, 'user', $5)`,
      [messageId, ticketId, user.id, user.name, ticket.message]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return getTicket(pool, ticketId);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function updateTicket(pool, user, ticketId, update) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query(
      'SELECT owner_user_id, status FROM support_tickets WHERE id = $1 FOR UPDATE',
      [ticketId]
    );
    if (!result.rowCount) throw new ApiError(404, 'Обращение не найдено');
    const ticket = result.rows[0];
    if (user.role !== 'admin' && ticket.owner_user_id !== user.id) {
      throw new ApiError(404, 'Обращение не найдено');
    }

    if (update.action === 'reply') {
      if (user.role !== 'admin' && ticket.status === 'resolved') {
        await client.query("UPDATE support_tickets SET status = 'open' WHERE id = $1", [ticketId]);
      }
      await client.query(
        `INSERT INTO support_messages
          (id, ticket_id, author_user_id, author_name, author_role, body)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), ticketId, user.id, user.name, user.role, update.message]
      );
      await client.query('UPDATE support_tickets SET updated_at = now() WHERE id = $1', [ticketId]);
    } else {
      if (user.role !== 'admin') throw new ApiError(403, 'Изменять статус может только администратор');
      await client.query(
        'UPDATE support_tickets SET status = $1, updated_at = now() WHERE id = $2',
        [update.status, ticketId]
      );
    }
    await client.query('COMMIT');
    transactionOpen = false;
    return getTicket(pool, ticketId);
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  createTicketSchema,
  updateTicketSchema,
  listTickets,
  createTicket,
  updateTicket
};
