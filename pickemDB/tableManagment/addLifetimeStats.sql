BEGIN;

ALTER TABLE swimswam_user
  ADD COLUMN IF NOT EXISTS total_points_scored BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS competitions_entered BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS highest_rank BIGINT;

CREATE OR REPLACE FUNCTION refresh_lifetime_stats(target_users integer[])
RETURNS void LANGUAGE sql AS $$
  UPDATE swimswam_user u
  SET total_points_scored = (
        SELECT COALESCE(SUM(uc.total_score), 0)
        FROM usercompetitions uc
        WHERE uc.public_user_id = u.public_user_id
      ),
      competitions_entered = (
        SELECT COUNT(*)
        FROM usercompetitions uc
        WHERE uc.public_user_id = u.public_user_id
      ),
      highest_rank = (
        SELECT MIN(ranked.place)
        FROM (
          SELECT uc.public_user_id,
                 RANK() OVER (PARTITION BY uc.comp_id ORDER BY COALESCE(uc.total_score, 0) DESC) AS place
          FROM usercompetitions uc
          JOIN competitions c ON c.comp_id = uc.comp_id AND c.status = 'completed'
          WHERE uc.comp_id IN (
            SELECT own.comp_id FROM usercompetitions own
            WHERE own.public_user_id = u.public_user_id
          )
        ) ranked
        WHERE ranked.public_user_id = u.public_user_id
      )
  WHERE target_users IS NULL OR u.public_user_id = ANY(target_users);
$$;

CREATE OR REPLACE FUNCTION lock_lifetime_stats()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(1463899187, 1);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION refresh_lifetime_stats_after_entries()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  affected integer[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT id) INTO affected FROM (
      SELECT public_user_id AS id FROM new_entries
      UNION
      SELECT uc.public_user_id FROM usercompetitions uc
      WHERE uc.comp_id IN (SELECT comp_id FROM new_entries)
    ) users;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT id) INTO affected FROM (
      SELECT public_user_id AS id FROM old_entries
      UNION
      SELECT uc.public_user_id FROM usercompetitions uc
      WHERE uc.comp_id IN (SELECT comp_id FROM old_entries)
    ) users;
  ELSE
    SELECT array_agg(DISTINCT id) INTO affected FROM (
      SELECT public_user_id AS id FROM new_entries
      UNION SELECT public_user_id FROM old_entries
      UNION
      SELECT uc.public_user_id FROM usercompetitions uc
      WHERE uc.comp_id IN (
        SELECT comp_id FROM new_entries UNION SELECT comp_id FROM old_entries
      )
    ) users;
  END IF;
  IF affected IS NOT NULL THEN
    PERFORM refresh_lifetime_stats(affected);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION refresh_lifetime_stats_after_competitions()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  affected integer[];
BEGIN
  SELECT array_agg(DISTINCT uc.public_user_id) INTO affected
  FROM usercompetitions uc
  JOIN new_competitions n ON n.comp_id = uc.comp_id
  JOIN old_competitions o ON o.comp_id = n.comp_id
  WHERE n.status IS DISTINCT FROM o.status;
  IF affected IS NOT NULL THEN
    PERFORM refresh_lifetime_stats(affected);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS lifetime_stats_entries_lock ON usercompetitions;
CREATE TRIGGER lifetime_stats_entries_lock BEFORE INSERT OR UPDATE OR DELETE ON usercompetitions
FOR EACH STATEMENT EXECUTE FUNCTION lock_lifetime_stats();
DROP TRIGGER IF EXISTS lifetime_stats_entries_insert ON usercompetitions;
CREATE TRIGGER lifetime_stats_entries_insert AFTER INSERT ON usercompetitions
REFERENCING NEW TABLE AS new_entries FOR EACH STATEMENT EXECUTE FUNCTION refresh_lifetime_stats_after_entries();
DROP TRIGGER IF EXISTS lifetime_stats_entries_update ON usercompetitions;
CREATE TRIGGER lifetime_stats_entries_update AFTER UPDATE ON usercompetitions
REFERENCING OLD TABLE AS old_entries NEW TABLE AS new_entries FOR EACH STATEMENT EXECUTE FUNCTION refresh_lifetime_stats_after_entries();
DROP TRIGGER IF EXISTS lifetime_stats_entries_delete ON usercompetitions;
CREATE TRIGGER lifetime_stats_entries_delete AFTER DELETE ON usercompetitions
REFERENCING OLD TABLE AS old_entries FOR EACH STATEMENT EXECUTE FUNCTION refresh_lifetime_stats_after_entries();

DROP TRIGGER IF EXISTS lifetime_stats_competitions_lock ON competitions;
CREATE TRIGGER lifetime_stats_competitions_lock BEFORE UPDATE ON competitions
FOR EACH STATEMENT EXECUTE FUNCTION lock_lifetime_stats();
DROP TRIGGER IF EXISTS lifetime_stats_competitions_update ON competitions;
CREATE TRIGGER lifetime_stats_competitions_update AFTER UPDATE ON competitions
REFERENCING OLD TABLE AS old_competitions NEW TABLE AS new_competitions FOR EACH STATEMENT EXECUTE FUNCTION refresh_lifetime_stats_after_competitions();

SELECT pg_advisory_xact_lock(1463899187, 1);
SELECT refresh_lifetime_stats(NULL);

COMMIT;
