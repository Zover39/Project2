ALTER TABLE email_verification_challenges
  DROP CONSTRAINT IF EXISTS email_verification_challenges_intent_check;

ALTER TABLE email_verification_challenges
  ADD CONSTRAINT email_verification_challenges_intent_check
  CHECK (intent IN ('register', 'login', 'reset'));
