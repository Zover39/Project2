const { z } = require('zod');
const { getPool } = require('../../../../server/db');
const { requireUser } = require('../../../../server/auth');
const {
  ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody
} = require('../../../../server/http');
const { checkRateLimit } = require('../../../../server/rate-limit');
const localDb = require('../../../../server/local-db');
const {
  canAccessTripPassport, emptyTripPassport, getTripPassport, saveTripPassport, tripPassportSchema
} = require('../../../../server/trip-passports');

const bookingIdSchema = z.string().uuid();
const isSQLiteMode = () => !process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PUT'].includes(req.method)) return methodNotAllowed(res, ['GET', 'PUT']);

  try {
    const bookingId = bookingIdSchema.parse(req.query.bookingId);
    const user = await requireUser(req);
    const sqliteMode = isSQLiteMode();
    const pool = sqliteMode ? null : getPool();
    const canAccess = sqliteMode
      ? localDb.canAccessTripPassport(bookingId, user.id)
      : await canAccessTripPassport(pool, bookingId, user.id);
    if (!canAccess) throw new ApiError(404, 'Поездка не найдена или у вас нет к ней доступа');

    if (req.method === 'GET') {
      const passport = sqliteMode
        ? localDb.getTripPassport(bookingId) || emptyTripPassport()
        : await getTripPassport(pool, bookingId);
      return res.status(200).json({ passport });
    }

    ensureSameOrigin(req);
    if (sqliteMode) localDb.checkAuthRateLimit(`trip-passport:${user.id}:${bookingId}`, 120, 600);
    else await checkRateLimit(pool, `trip-passport:${user.id}:${bookingId}`, 120, 600);
    const passport = tripPassportSchema.parse(requireJsonBody(req));
    const booking = sqliteMode
      ? localDb.getBookingById(bookingId)
      : (await pool.query('SELECT trip FROM bookings WHERE id = $1', [bookingId])).rows[0];
    if (!booking) throw new ApiError(404, 'Поездка не найдена или у вас нет к ней доступа');
    const trip = booking.trip;
    const departureDate = trip?.departureDate;
    const checkOutDate = trip?.checkOutDate;
    if (passport.items.some(item => (
      (departureDate && item.date < departureDate)
      || (checkOutDate && item.date > checkOutDate)
    ))) {
      throw new ApiError(400, 'События маршрута должны быть в пределах дат поездки');
    }
    const savedPassport = sqliteMode
      ? localDb.saveTripPassport(bookingId, user.id, passport)
      : await saveTripPassport(pool, bookingId, user.id, passport);
    return res.status(200).json({ passport: savedPassport });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Проверьте данные паспорта поездки' });
    }
    return handleApiError(res, error);
  }
}
