-- driving pays in paydays: progress towards the next one, kept per player
ALTER TABLE players ADD COLUMN IF NOT EXISTS pay_seconds real NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS pay_bonus integer NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS pay_count integer NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS pay_last integer NOT NULL DEFAULT 0;
