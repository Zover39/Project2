import { getBookings, getHotels, getLogs, getUsers } from '../../server/store';
const localDb = require('../../server/local-db');

export default function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  if (process.env.AUTH_BACKEND_MODE === 'sqlite') {
    const admin = localDb.listUsers().find(user => user.role === 'admin');
    const users = localDb.listUsers();
    const bookings = admin ? localDb.listBookings(admin, true) : [];
    const activeBookings = bookings.filter(booking => !['cancelled_demo', 'rejected_demo'].includes(booking.status));
    const totalRevenue = activeBookings.reduce((sum, booking) => sum + Number(booking.price || 0), 0);
    const countryStats = activeBookings.reduce((acc, booking) => {
      const country = booking.hotel?.country || 'Другое';
      acc[country] = (acc[country] || 0) + 1;
      return acc;
    }, {});
    return res.status(200).json({
      metrics: {
        totalBookings: bookings.length,
        activeBookings: activeBookings.length,
        cancelledBookings: bookings.filter(booking => booking.status === 'cancelled_demo').length,
        totalRevenue,
        avgCheck: activeBookings.length ? Math.round(totalRevenue / activeBookings.length) : 0,
        totalHotels: getHotels().length,
        totalUsers: users.length,
        bannedUsers: users.filter(user => user.isBanned).length,
        topCountries: Object.entries(countryStats).map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count)
      }
    });
  }
  const bookings = getBookings();
  const hotels = getHotels();
  const users = getUsers();
  const logs = getLogs();

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled_demo');
  const cancelledBookings = bookings.filter((b) => b.status === 'cancelled_demo');
  const totalRevenue = activeBookings.reduce((sum, b) => sum + Number(b.price || 0), 0);
  const avgCheck = activeBookings.length ? Math.round(totalRevenue / activeBookings.length) : 0;

  const countryStats = activeBookings.reduce((acc, b) => {
    const country = b.hotel?.country || 'Другое';
    acc[country] = (acc[country] || 0) + 1;
    return acc;
  }, {});

  return res.status(200).json({
    metrics: {
      totalBookings: bookings.length,
      activeBookings: activeBookings.length,
      cancelledBookings: cancelledBookings.length,
      totalRevenue,
      avgCheck,
      totalHotels: hotels.length,
      totalUsers: users.length,
      bannedUsers: users.filter((u) => u.isBanned).length,
      recentLogsCount: logs.length,
      topCountries: Object.entries(countryStats)
        .map(([country, count]) => ({ country, count }))
        .sort((a, b) => b.count - a.count)
    }
  });
}
