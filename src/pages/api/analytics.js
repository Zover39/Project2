const { getPool } = require('../../server/db');
const { requireAdmin } = require('../../server/auth');
const { handleApiError, methodNotAllowed } = require('../../server/http');

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  try {
    await requireAdmin(req);
    const pool = getPool();
    const [bookingResult, catalogResult, userResult, auditResult, countryResult] = await Promise.all([
      pool.query(
        `SELECT count(*)::int AS total_bookings,
                count(*) FILTER (WHERE status NOT IN ('cancelled_demo', 'rejected_demo'))::int AS active_bookings,
                count(*) FILTER (WHERE status = 'cancelled_demo')::int AS cancelled_bookings,
                COALESCE(sum(price) FILTER (WHERE status NOT IN ('cancelled_demo', 'rejected_demo')), 0) AS total_revenue
           FROM bookings`
      ),
      pool.query('SELECT count(*)::int AS total_hotels FROM hotels'),
      pool.query(
        `SELECT count(*)::int AS total_users,
                count(*) FILTER (WHERE is_banned)::int AS banned_users
           FROM users`
      ),
      pool.query('SELECT count(*)::int AS total FROM audit_events'),
      pool.query(
        `SELECT COALESCE(hotel_snapshot->>'country', 'Другое') AS country, count(*)::int AS count
           FROM bookings
          WHERE status NOT IN ('cancelled_demo', 'rejected_demo')
          GROUP BY 1 ORDER BY count DESC`
      )
    ]);
    const bookings = bookingResult.rows[0];
    const activeBookings = bookings.active_bookings;
    const totalRevenue = Number(bookings.total_revenue);
    return res.status(200).json({
      metrics: {
        totalBookings: bookings.total_bookings,
        activeBookings,
        cancelledBookings: bookings.cancelled_bookings,
        totalRevenue,
        avgCheck: activeBookings ? Math.round(totalRevenue / activeBookings) : 0,
        totalHotels: catalogResult.rows[0].total_hotels,
        totalUsers: userResult.rows[0].total_users,
        bannedUsers: userResult.rows[0].banned_users,
        recentLogsCount: auditResult.rows[0].total,
        topCountries: countryResult.rows
      }
    });
  } catch (error) {
    return handleApiError(res, error);
  }
}
