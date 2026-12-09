CREATE TABLE telegram_auth_requests (
  token_hash char(64) PRIMARY KEY,
  phone_e164 varchar(16) NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX telegram_auth_requests_expires_at_idx ON telegram_auth_requests(expires_at);
