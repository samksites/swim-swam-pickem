export const competitionPageQueries = {
  competition: `
    SELECT comp_id, title, status, submitted_entries, picks_per_event
    FROM competitions
    WHERE comp_id = $1 AND status IN ('current', 'completed');
  `,
  leaderboard: `
    SELECT uc.user_competition_id, uc.public_user_id, u.username,
           COALESCE(uc.total_score, 0)::int AS total_score,
           RANK() OVER (ORDER BY COALESCE(uc.total_score, 0) DESC)::int AS rank
    FROM usercompetitions uc
    JOIN swimswam_user u ON u.public_user_id = uc.public_user_id
    WHERE uc.comp_id = $1
    ORDER BY rank, u.username, uc.user_competition_id;
  `,
  publicEntry: `
    SELECT uc.user_competition_id, u.username
    FROM usercompetitions uc
    JOIN competitions c ON c.comp_id = uc.comp_id
    JOIN swimswam_user u ON u.public_user_id = uc.public_user_id
    WHERE uc.comp_id = $1 AND uc.user_competition_id = $2
      AND c.status IN ('current', 'completed');
  `,
  picks: `
    SELECT d.day_title, e.event_id, e.event_title, p.pick_id,
           s1.swimmer_name AS first_pick, s2.swimmer_name AS second_pick,
           s3.swimmer_name AS third_pick, s4.swimmer_name AS fourth_pick,
           ARRAY(
             SELECT CASE
               WHEN prediction.swimmer_id IS NULL OR NOT EXISTS (
                 SELECT 1 FROM (VALUES
                   (r.swimmer_id_1, r.result_1), (r.swimmer_id_2, r.result_2),
                   (r.swimmer_id_3, r.result_3), (r.swimmer_id_4, r.result_4)
                 ) AS saved(swimmer_id, result_place)
                 WHERE saved.swimmer_id IS NOT NULL
               ) THEN NULL
               ELSE COALESCE((
                 SELECT SUM(CASE WHEN prediction.predicted_place = actual.result_place THEN 3 ELSE 1 END)::int
                 FROM (VALUES
                   (r.swimmer_id_1, r.result_1), (r.swimmer_id_2, r.result_2),
                   (r.swimmer_id_3, r.result_3), (r.swimmer_id_4, r.result_4)
                 ) AS actual(swimmer_id, result_place)
                 WHERE actual.swimmer_id = prediction.swimmer_id
               ), 0)
             END
             FROM (VALUES
               (p.predicted_winner_id, 1), (p.predicted_second_id, 2),
               (p.predicted_third_id, 3), (p.predicted_fourth_id, 4)
             ) AS prediction(swimmer_id, predicted_place)
             ORDER BY prediction.predicted_place
           ) AS pick_points
    FROM competitiondays d
    JOIN competitionevent e ON e.day_id = d.day_id
    JOIN usercompetitions uc ON uc.comp_id = d.comp_id AND uc.user_competition_id = $2
    LEFT JOIN picks p ON p.user_competition_id = uc.user_competition_id AND p.event_id = e.event_id
    LEFT JOIN results r ON r.competition_id = d.comp_id AND r.event_id = e.event_id
    LEFT JOIN swimmers s1 ON s1.swimmer_id = p.predicted_winner_id
    LEFT JOIN swimmers s2 ON s2.swimmer_id = p.predicted_second_id
    LEFT JOIN swimmers s3 ON s3.swimmer_id = p.predicted_third_id
    LEFT JOIN swimmers s4 ON s4.swimmer_id = p.predicted_fourth_id
    WHERE d.comp_id = $1
    ORDER BY d.day_order, d.day_id, e.event_order, e.event_id;
  `,
};
