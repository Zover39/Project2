CREATE TABLE IF NOT EXISTS email_verification_challenges (
  email varchar(254) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  intent varchar(16) NOT NULL CHECK (intent IN ('register', 'login')),
  code_salt char(32) NOT NULL,
  code_hash char(128) NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  last_sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique_idx
  ON users (lower(email))
  WHERE email IS NOT NULL AND email <> '';
