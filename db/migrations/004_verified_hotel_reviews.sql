CREATE TABLE hotel_reviews (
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
CREATE INDEX hotel_reviews_hotel_status_created_idx ON hotel_reviews(hotel_id, status, created_at DESC);
CREATE INDEX hotel_reviews_user_created_idx ON hotel_reviews(user_id, created_at DESC);

CREATE TABLE hotel_review_likes (
  review_id uuid NOT NULL REFERENCES hotel_reviews(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, user_id)
);
