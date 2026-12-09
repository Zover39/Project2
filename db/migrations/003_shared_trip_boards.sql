CREATE TABLE trip_boards (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title varchar(100) NOT NULL,
  budget numeric(14, 2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  status varchar(16) NOT NULL DEFAULT 'voting' CHECK (status IN ('voting', 'decided')),
  chosen_hotel_id varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(title)) >= 3)
);
CREATE INDEX trip_boards_owner_updated_idx ON trip_boards(owner_user_id, updated_at DESC);

CREATE TABLE trip_board_members (
  id uuid PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES trip_boards(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  invited_phone_e164 varchar(16),
  invited_email varchar(254),
  role varchar(12) NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((invited_phone_e164 IS NOT NULL) <> (invited_email IS NOT NULL))
);
CREATE UNIQUE INDEX trip_board_members_user_idx
  ON trip_board_members(board_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX trip_board_members_phone_idx ON trip_board_members(board_id, invited_phone_e164)
  WHERE invited_phone_e164 IS NOT NULL;
CREATE UNIQUE INDEX trip_board_members_email_idx ON trip_board_members(board_id, invited_email)
  WHERE invited_email IS NOT NULL;

CREATE TABLE trip_board_hotels (
  id uuid PRIMARY KEY,
  board_id uuid NOT NULL REFERENCES trip_boards(id) ON DELETE CASCADE,
  hotel_id varchar(100) NOT NULL,
  hotel_snapshot jsonb NOT NULL,
  added_by_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (board_id, hotel_id)
);

CREATE TABLE trip_board_votes (
  id uuid PRIMARY KEY,
  board_id uuid NOT NULL,
  hotel_id varchar(100) NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote varchar(8) NOT NULL CHECK (vote IN ('like', 'pass')),
  comment varchar(280) NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (board_id, hotel_id) REFERENCES trip_board_hotels(board_id, hotel_id) ON DELETE CASCADE,
  UNIQUE (board_id, hotel_id, user_id)
);
CREATE INDEX trip_board_votes_board_hotel_idx ON trip_board_votes(board_id, hotel_id);
