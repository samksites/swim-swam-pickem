BEGIN;

ALTER TABLE competitions
  ADD COLUMN IF NOT EXISTS submitted_entries INT NOT NULL DEFAULT 0 CHECK (submitted_entries >= 0),
  ADD COLUMN IF NOT EXISTS entries_counted_at TIMESTAMP;

CREATE OR REPLACE FUNCTION snapshot_submitted_entries()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('current', 'completed') AND NEW.entries_counted_at IS NULL THEN
    SELECT COUNT(*) INTO NEW.submitted_entries
    FROM usercompetitions uc
    WHERE uc.comp_id = NEW.comp_id AND uc.picks_status = 1;
    NEW.entries_counted_at := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS snapshot_submitted_entries_on_close ON competitions;
CREATE TRIGGER snapshot_submitted_entries_on_close
BEFORE INSERT OR UPDATE OF status ON competitions
FOR EACH ROW EXECUTE FUNCTION snapshot_submitted_entries();

UPDATE competitions SET status = status
WHERE status IN ('current', 'completed') AND entries_counted_at IS NULL;

COMMIT;
