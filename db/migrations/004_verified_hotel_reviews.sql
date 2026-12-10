CREATE TABLE IF NOT EXISTS hotel_reviews (
  id uuid PRIMARY KEY,
  hotel_id varchar(100) NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verified_booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  author_name varchar(120) NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text varchar(1000) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'published', 'rejected')),
  admin_reply varchar(2000) NOT NULL DEFAULT '',
  likes integer NOT NULL DEFAULT 0 CHECK (likes >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hotel_id, user_id)
);
ALTER TABLE hotel_reviews
  ADD COLUMN IF NOT EXISTS verified_booking_id uuid REFERENCES bookings(id) ON DELETE CASCADE;
ALTER TABLE hotel_reviews
  ADD COLUMN IF NOT EXISTS author_name varchar(120) NOT NULL DEFAULT '';
UPDATE hotel_reviews r
   SET author_name = u.name
  FROM users u
 WHERE r.user_id = u.id AND r.author_name = '';
CREATE INDEX IF NOT EXISTS hotel_reviews_hotel_status_created_idx ON hotel_reviews(hotel_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS hotel_reviews_user_created_idx ON hotel_reviews(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hotel_review_likes (
  review_id uuid NOT NULL REFERENCES hotel_reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);
