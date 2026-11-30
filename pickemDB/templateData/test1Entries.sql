-- Development fixture: creates five non-login users and complete entries for Test 1.
-- Requires the picks-status, lifetime-stats, and submitted-entries migrations.
-- Run only against test data. Existing users and picks are not overwritten.
-- This fixture deliberately adds its entries to an already-closed meet's snapshot.
-- Running it again fails rather than changing the previously created entries.
BEGIN;

SELECT pg_advisory_xact_lock(1463899187, 1);
LOCK TABLE swimswam_user IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  first_user_id integer;
  seed_number integer;
  seed_user_id integer;
  seed_entry_id integer;
  event_row record;
  swimmer_ids integer[];
BEGIN
  PERFORM 1 FROM competitions WHERE comp_id = 1 AND title = 'Test 1' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition 1 named Test 1 was not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM competitiondays d JOIN competitionevent e ON e.day_id = d.day_id
    WHERE d.comp_id = 1
  ) OR EXISTS (
    SELECT 1 FROM competitiondays d JOIN competitionevent e ON e.day_id = d.day_id
    WHERE d.comp_id = 1 AND NOT EXISTS (
      SELECT 1 FROM swimmers s WHERE s.event_id = e.event_id
    )
  ) THEN
    RAISE EXCEPTION 'Test 1 must have events, each with at least one swimmer';
  END IF;

  IF EXISTS (
    SELECT 1 FROM swimswam_user
    WHERE username IN ('test1_fan_1', 'test1_fan_2', 'test1_fan_3', 'test1_fan_4', 'test1_fan_5')
       OR email IN ('test1_fan_1@example.com', 'test1_fan_2@example.com',
                    'test1_fan_3@example.com', 'test1_fan_4@example.com', 'test1_fan_5@example.com')
  ) THEN
    RAISE EXCEPTION 'Test 1 fixture usernames or emails already exist; no data was changed';
  END IF;

  SELECT COALESCE(MAX(public_user_id), 1000) INTO first_user_id FROM swimswam_user;
  FOR seed_number IN 1..5 LOOP
    seed_user_id := first_user_id + seed_number;
    INSERT INTO swimswam_user (public_user_id, username, email, admin)
    VALUES (seed_user_id, 'test1_fan_' || seed_number, 'test1_fan_' || seed_number || '@example.com', false);

    INSERT INTO usercompetitions (public_user_id, comp_id, picks_status)
    VALUES (seed_user_id, 1, 1)
    RETURNING user_competition_id INTO seed_entry_id;

    FOR event_row IN
      SELECT e.event_id, c.picks_per_event
      FROM competitions c
      JOIN competitiondays d ON d.comp_id = c.comp_id
      JOIN competitionevent e ON e.day_id = d.day_id
      WHERE c.comp_id = 1
      ORDER BY d.day_order, d.day_id, e.event_order, e.event_id
    LOOP
      SELECT array_agg(s.swimmer_id ORDER BY s.swimmer_id) INTO swimmer_ids
      FROM swimmers s WHERE s.event_id = event_row.event_id;

      INSERT INTO picks (user_competition_id, event_id, predicted_winner_id,
                         predicted_second_id, predicted_third_id, predicted_fourth_id)
      SELECT seed_entry_id, event_row.event_id,
             selected[1], selected[2], selected[3], selected[4]
      FROM (
        SELECT array_agg(swimmer_ids[((seed_number - 1 + slot - 1) % cardinality(swimmer_ids)) + 1]
                         ORDER BY slot) AS selected
        FROM generate_series(1, LEAST(event_row.picks_per_event, cardinality(swimmer_ids))) AS slot
      ) choices;
    END LOOP;

    UPDATE usercompetitions uc
    SET total_score = COALESCE((
      SELECT SUM(CASE WHEN prediction.predicted_place = actual.result_place THEN 3 ELSE 1 END)::int
      FROM picks p
      JOIN results r ON r.competition_id = uc.comp_id AND r.event_id = p.event_id
      CROSS JOIN LATERAL (VALUES
        (p.predicted_winner_id, 1), (p.predicted_second_id, 2),
        (p.predicted_third_id, 3), (p.predicted_fourth_id, 4)
      ) AS prediction(swimmer_id, predicted_place)
      JOIN LATERAL (VALUES
        (r.swimmer_id_1, r.result_1), (r.swimmer_id_2, r.result_2),
        (r.swimmer_id_3, r.result_3), (r.swimmer_id_4, r.result_4)
      ) AS actual(swimmer_id, result_place) ON actual.swimmer_id = prediction.swimmer_id
      WHERE p.user_competition_id = uc.user_competition_id
    ), 0)
    WHERE uc.user_competition_id = seed_entry_id;
  END LOOP;

  UPDATE competitions SET submitted_entries = submitted_entries + 5
  WHERE comp_id = 1 AND entries_counted_at IS NOT NULL;
END;
$$;

COMMIT;
