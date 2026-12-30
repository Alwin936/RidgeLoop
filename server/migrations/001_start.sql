-- Ridge Loop: players, the cars they own, and how their coins came and went.
CREATE TABLE players (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL DEFAULT 'Driver',
  login       text UNIQUE,                              -- lower case; empty until the player saves the account
  pass_hash   text,                                     -- scrypt: salt:hash, never the password
  coins       bigint NOT NULL DEFAULT 0 CHECK (coins >= 0),
  drive_at    timestamptz NOT NULL DEFAULT now(),       -- last driving report, limits how fast coins can come in
  last_report uuid,                                     -- a report sent twice is counted once
  created_at  timestamptz NOT NULL DEFAULT now(),
  seen_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((login IS NULL) = (pass_hash IS NULL))
);

-- a signed-in browser; only a hash of its token is stored
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  player_id  uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_player ON sessions (player_id);

-- one row per car a player owns, with the distance driven in that car
CREATE TABLE owned_cars (
  player_id uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  car       text NOT NULL,                              -- the id in cars.json
  price     integer NOT NULL CHECK (price >= 0),        -- what was paid; 0 for the starter car
  metres    double precision NOT NULL DEFAULT 0 CHECK (metres >= 0),
  bought_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, car)
);

-- every change of a balance except driving, which is added up per report
CREATE TABLE coin_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  amount    bigint NOT NULL,
  reason    text NOT NULL,                              -- drive, race, online race, car
  detail    jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coin_log_player ON coin_log (player_id, at DESC);

-- races against the computer: opened at the start, paid once at the finish
CREATE TABLE races (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id   uuid NOT NULL REFERENCES players ON DELETE CASCADE,
  car         text NOT NULL,
  tier        text NOT NULL,
  track       text NOT NULL,
  laps        smallint NOT NULL,
  level       smallint NOT NULL,
  rivals      smallint NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  seconds     real,
  place       smallint,
  coins       integer
);
CREATE INDEX races_player ON races (player_id, started_at DESC);
