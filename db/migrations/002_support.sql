CREATE TABLE support_tickets (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject varchar(140) NOT NULL,
  category varchar(24) NOT NULL CHECK (category IN ('booking', 'payment', 'trip', 'account', 'other')),
  status varchar(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(subject)) >= 4)
);
CREATE INDEX support_tickets_owner_updated_idx ON support_tickets(owner_user_id, updated_at DESC);
CREATE INDEX support_tickets_status_updated_idx ON support_tickets(status, updated_at DESC);

CREATE TABLE support_messages (
  id uuid PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author_name varchar(100) NOT NULL,
  author_role varchar(16) NOT NULL CHECK (author_role IN ('user', 'admin')),
  body varchar(2000) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(body)) >= 5)
);
CREATE INDEX support_messages_ticket_created_idx ON support_messages(ticket_id, created_at);
