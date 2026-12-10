const { ApiError } = require('./http');

const serializeReview = row => ({
  id: row.id,
  hotelId: row.hotel_id,
  userId: row.user_id,
  author: row.author_name,
  date: new Date(row.created_at).toLocaleDateString('ru-RU'),
  rating: Number(row.rating),
  text: row.review_text,
  status: row.status,
  adminReply: row.admin_reply || '',
  likes: Number(row.likes) || 0,
  verifiedStay: true,
  verifiedBookingId: row.verified_booking_id
});

async function findCompletedStay(pool, user, hotelId) {
  const result = await pool.query(
    `SELECT b.id FROM bookings b
      WHERE b.status = 'completed_demo'
        AND b.hotel_snapshot->>'id' = $2
        AND (
          b.owner_user_id = $1
          OR EXISTS (
            SELECT 1 FROM booking_invites i
             WHERE i.booking_id = b.id
               AND i.accepted_by_user_id = $1
               AND i.status = 'accepted'
          )
        )
      ORDER BY b.updated_at DESC, b.created_at DESC LIMIT 1`,
    [user.id, hotelId]
  );
  return result.rows[0]?.id || '';
}

async function listReviews(pool, user) {
  const result = await pool.query(
    `SELECT id, hotel_id, user_id, verified_booking_id, author_name, rating, review_text,
            status, admin_reply, likes, created_at
       FROM hotel_reviews
      WHERE $1 = 'admin' OR status = 'published' OR user_id = $2
      ORDER BY created_at DESC, id`,
    [user.role, user.id]
  );
  return result.rows.map(serializeReview);
}

async function createReview(pool, user, input, reviewId) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query(
      `SELECT b.id FROM bookings b
        WHERE b.status = 'completed_demo'
          AND b.hotel_snapshot->>'id' = $2
          AND (
            b.owner_user_id = $1
            OR EXISTS (
              SELECT 1 FROM booking_invites i
               WHERE i.booking_id = b.id
                 AND i.accepted_by_user_id = $1
                 AND i.status = 'accepted'
            )
          )
        ORDER BY b.updated_at DESC, b.created_at DESC LIMIT 1`,
      [user.id, input.hotelId]
    );
    if (!result.rowCount) throw new ApiError(403, 'Оставить отзыв можно только после завершённой поездки в этот отель');
    await client.query(
      `INSERT INTO hotel_reviews
        (id, hotel_id, user_id, verified_booking_id, author_name, rating, review_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [reviewId, input.hotelId, user.id, result.rows[0].id, user.name, input.rating, input.text]
    );
    await client.query('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const [saved, ratingResult] = await Promise.all([
    pool.query('SELECT * FROM hotel_reviews WHERE id = $1', [reviewId]),
    pool.query(
      `SELECT AVG(rating) AS average FROM hotel_reviews
        WHERE hotel_id = $1 AND status = 'published'`,
      [input.hotelId]
    )
  ]);
  return {
    review: serializeReview(saved.rows[0]),
    rating: ratingResult.rows[0].average == null ? 0 : Number(Number(ratingResult.rows[0].average).toFixed(1))
  };
}

async function updateReview(pool, reviewId, user, input) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query('SELECT * FROM hotel_reviews WHERE id = $1 FOR UPDATE', [reviewId]);
    if (!result.rowCount) throw new ApiError(404, 'Отзыв не найден');
    if (result.rows[0].hotel_id !== input.hotelId) throw new ApiError(404, 'Отзыв не найден');
    if (input.action === 'moderate') {
      await client.query('UPDATE hotel_reviews SET status = $2 WHERE id = $1', [reviewId, input.status]);
    } else if (input.action === 'reply') {
      await client.query('UPDATE hotel_reviews SET admin_reply = $2 WHERE id = $1', [reviewId, input.text]);
    } else {
      if (result.rows[0].status !== 'published' || result.rows[0].user_id === user.id) {
        throw new ApiError(404, 'Этот отзыв нельзя отметить');
      }
      await client.query(
        'INSERT INTO hotel_review_likes (review_id, user_id) VALUES ($1, $2)',
        [reviewId, user.id]
      );
      await client.query('UPDATE hotel_reviews SET likes = likes + 1 WHERE id = $1', [reviewId]);
    }
    const updated = await client.query('SELECT * FROM hotel_reviews WHERE id = $1', [reviewId]);
    const rating = await client.query(
      `SELECT AVG(rating) AS average FROM hotel_reviews
        WHERE hotel_id = $1 AND status = 'published'`,
      [input.hotelId]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return {
      review: serializeReview(updated.rows[0]),
      rating: rating.rows[0].average == null ? 0 : Number(Number(rating.rows[0].average).toFixed(1))
    };
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function deleteReview(pool, reviewId, hotelId) {
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const result = await client.query(
      'DELETE FROM hotel_reviews WHERE id = $1 AND hotel_id = $2 RETURNING hotel_id',
      [reviewId, hotelId]
    );
    if (!result.rowCount) throw new ApiError(404, 'Отзыв не найден');
    const rating = await client.query(
      `SELECT AVG(rating) AS average FROM hotel_reviews
        WHERE hotel_id = $1 AND status = 'published'`,
      [hotelId]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return {
      hotelId,
      rating: rating.rows[0].average == null ? 0 : Number(Number(rating.rows[0].average).toFixed(1))
    };
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  findCompletedStay,
  listReviews,
  createReview,
  updateReview,
  deleteReview
};
