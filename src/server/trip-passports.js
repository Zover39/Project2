const { ApiError } = require('./http');
const { z } = require('zod');

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

const tripPassportSchema = z.object({
  items: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(120),
    date: dateSchema,
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    details: z.string().max(300).default('')
  }).strict()).max(100).default([]),
  checklist: z.record(z.string().min(1).max(40), z.boolean()).default({}),
  tasks: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(120),
    dueDate: dateSchema.or(z.literal('')).default(''),
    done: z.boolean().default(false)
  }).strict()).max(40).default([]),
  notes: z.string().max(2000).default(''),
  contact: z.object({
    name: z.string().trim().max(100).default(''),
    phone: z.string().trim().max(40).default(''),
    details: z.string().trim().max(300).default('')
  }).strict().default({ name: '', phone: '', details: '' })
}).strict().superRefine((passport, context) => {
  if (Object.keys(passport.checklist).length > 50) {
    context.addIssue({ code: 'custom', message: 'Слишком много пунктов чек-листа', path: ['checklist'] });
  }
});

const emptyTripPassport = () => ({
  items: [],
  checklist: {},
  tasks: [],
  notes: '',
  contact: { name: '', phone: '', details: '' }
});

async function canAccessTripPassport(pool, bookingId, userId) {
  const result = await pool.query(
    `SELECT 1 FROM bookings b
      WHERE b.id = $1
        AND (
          b.owner_user_id = $2
          OR EXISTS (
            SELECT 1 FROM booking_invites i
             WHERE i.booking_id = b.id
               AND i.accepted_by_user_id = $2
               AND i.status = 'accepted'
          )
        )`,
    [bookingId, userId]
  );
  return result.rowCount > 0;
}

async function getTripPassport(pool, bookingId) {
  const result = await pool.query(
    'SELECT passport FROM trip_passports WHERE booking_id = $1',
    [bookingId]
  );
  return result.rowCount ? tripPassportSchema.parse(result.rows[0].passport) : emptyTripPassport();
}

async function saveTripPassport(pool, bookingId, userId, passport) {
  await pool.query(
    `INSERT INTO trip_passports (booking_id, updated_by_user_id, passport)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (booking_id) DO UPDATE SET
       updated_by_user_id = EXCLUDED.updated_by_user_id,
       passport = EXCLUDED.passport,
       updated_at = now()`,
    [bookingId, userId, JSON.stringify(passport)]
  );
  return passport;
}

module.exports = {
  canAccessTripPassport,
  emptyTripPassport,
  getTripPassport,
  saveTripPassport,
  tripPassportSchema
};
