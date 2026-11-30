ALTER TABLE UserCompetitions
ADD COLUMN IF NOT EXISTS picks_status INT NOT NULL DEFAULT -1
CHECK (picks_status IN (-1, 1));
