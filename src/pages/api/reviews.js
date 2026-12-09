import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getPool } from '../../server/db';
import { requireUser } from '../../server/auth';
import { ApiError, ensureSameOrigin, handleApiError, methodNotAllowed, requireJsonBody } from '../../server/http';
import { checkRateLimit } from '../../server/rate-limit';
import localDb from '../../server/local-db';
import reviewStore from '../../server/reviews';

const isSQLiteMode = () => !process.env.DATABASE_URL && process.env.AUTH_BACKEND_MODE === 'sqlite';
const hotelIdSchema = z.union([z.string().trim(), z.number().finite()]).transform(String).pipe(z.string().min(1).max(100));

const createReviewSchema = z.object({
  hotelId: hotelIdSchema,
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().min(1).max(1000)
}).strict();

const updateReviewSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reply'), hotelId: hotelIdSchema, reviewId: z.string().uuid(), text: z.string().trim().min(1).max(2000) }).strict(),
  z.object({ action: z.literal('moderate'), hotelId: hotelIdSchema, reviewId: z.string().uuid(), status: z.enum(['published', 'rejected']) }).strict(),
  z.object({ action: z.literal('like'), hotelId: hotelIdSchema, reviewId: z.string().uuid() }).strict()
]);

const deleteReviewSchema = z.object({
  hotelId: hotelIdSchema,
  reviewId: z.string().uuid()
}).strict();

const rateLimit = async (user, key, limit, seconds) => {
  if (isSQLiteMode()) localDb.checkAuthRateLimit(`${key}:${user.id}`, limit, seconds);
  else await checkRateLimit(getPool(), `${key}:${user.id}`, limit, seconds);
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
    return methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
  }
  try {
    const user = await requireUser(req);
    if (req.method === 'GET') {
      const reviews = isSQLiteMode()
        ? localDb.listHotelReviews(user)
        : await reviewStore.listReviews(getPool(), user);
      return res.status(200).json({ reviews });
    }

    ensureSameOrigin(req);
    const body = requireJsonBody(req);
    if (req.method === 'POST') {
      if (user.role !== 'user') throw new ApiError(403, 'Оставлять отзывы могут только туристы');
      if (user.isBanned) throw new ApiError(403, 'Аккаунт ограничен');
      const input = createReviewSchema.parse(body);
      await rateLimit(user, 'review-create', 5, 300);
      const review = {
        id: randomUUID(),
        hotelId: input.hotelId,
        userId: user.id,
        author: user.name,
        rating: input.rating,
        text: input.text
      };
      let saved;
      let rating;
      if (isSQLiteMode()) {
        review.verifiedBookingId = localDb.findCompletedStay(user.id, input.hotelId);
        if (!review.verifiedBookingId) {
          throw new ApiError(403, 'Оставить отзыв можно только после завершённой поездки в этот отель');
        }
        saved = localDb.createHotelReview(review);
        rating = localDb.getHotelReviewRating(input.hotelId);
      } else {
        const result = await reviewStore.createReview(getPool(), user, input, review.id);
        saved = result.review;
        rating = result.rating;
      }
      return res.status(201).json({ review: saved, rating });
    }

    if (req.method === 'PATCH') {
      const input = updateReviewSchema.parse(body);
      if (input.action === 'like') {
        if (user.role !== 'user' || user.isBanned) throw new ApiError(403, 'Ставить отметки могут только активные аккаунты туристов');
        await rateLimit(user, 'review-like', 30, 600);
      } else if (user.role !== 'admin') {
        throw new ApiError(403, 'Модерировать отзывы может только администратор');
      }
      const result = isSQLiteMode()
        ? localDb.updateHotelReview({
          id: input.reviewId,
          hotelId: input.hotelId,
          action: input.action,
          status: input.status,
          text: input.text,
          userId: user.id
        })
        : await reviewStore.updateReview(getPool(), input.reviewId, user, input);
      if (!result) throw new ApiError(404, 'Отзыв не найден');
      return res.status(200).json(result);
    }

    if (user.role !== 'admin') throw new ApiError(403, 'Удалять отзывы может только администратор');
    const input = deleteReviewSchema.parse(body);
    const result = isSQLiteMode()
      ? localDb.deleteHotelReview(input.reviewId, input.hotelId)
      : await reviewStore.deleteReview(getPool(), input.reviewId, input.hotelId);
    if (!result || String(result.hotelId) !== String(input.hotelId)) throw new ApiError(404, 'Отзыв не найден');
    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: 'Проверьте данные отзыва' });
    if (error?.code === 'ERR_SQLITE_CONSTRAINT_UNIQUE') {
      return handleApiError(res, new ApiError(409, 'Вы уже отправили отзыв или отметили этот отзыв'));
    }
    return handleApiError(res, error);
  }
}
