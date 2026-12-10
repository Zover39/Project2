CREATE TABLE trip_passports (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  updated_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  passport jsonb NOT NULL DEFAULT '{"items":[],"checklist":{},"tasks":[],"notes":"","contact":{"name":"","phone":"","details":""}}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
