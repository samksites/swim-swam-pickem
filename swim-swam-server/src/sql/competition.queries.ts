// SQL queries for competition operations
// Using PostgreSQL parameterized queries ($1, $2, etc.) for security

export const queryCompetitionInfoUsers = {

  // Get all competitions
  getAllCompetitions: `
    SELECT 
      comp_id,
      title,
      created_on,
      entries_open,
      status,
      starts_on,
      gender,
      meet_type,
      picks_per_event
    FROM Competitions
    ORDER BY starts_on DESC
  `,
  // Get competition by ID
  getCompetitionById: `
    SELECT 
      comp_id,
      title,
      created_on,
      entries_open,
      status,
      starts_on,
      gender,
      meet_type,
      picks_per_event
    FROM Competitions
    WHERE comp_id = $1
  `,

  // Get open and upcoming competitions for public pages, regardless of starts_on date
  getActiveCompetitions: `
    SELECT 
      comp_id,
      title,
      created_on,
      status,
      starts_on,
      gender,
      meet_type,
      picks_per_event
    FROM Competitions
    WHERE status IN ('upcoming', 'open')
    ORDER BY starts_on ASC
  `,

  // Get competitions by status
  getCompetitionsByStatus: `
    SELECT 
      comp_id,
      title,
      created_on,
      entries_open,
      status,
      starts_on,
      gender,
      meet_type,
      picks_per_event
    FROM Competitions
    WHERE status = $1
    ORDER BY starts_on DESC
  `,

  getCompetitionFullById: `
    SELECT
      c.comp_id,
      c.title,
      c.entries_open,
      c.status,
      c.starts_on,
      c.gender,
      c.meet_type,
      c.picks_per_event,
      d.day_id,
      d.day_title,
      d.day_order,
      e.event_id,
      e.event_title,
      e.event_order,
      s.swimmer_id,
      s.swimmer_name,
      s.swimmer_time,
      s.place_finish
    FROM Competitions c
    LEFT JOIN CompetitionDays d ON d.comp_id = c.comp_id
    LEFT JOIN CompetitionEvent e ON e.day_id = d.day_id
    LEFT JOIN Swimmers s ON s.event_id = e.event_id
    WHERE c.comp_id = $1
    ORDER BY
      d.day_order ASC NULLS LAST,
      e.event_order ASC NULLS LAST,
      s.place_finish ASC NULLS LAST,
      s.swimmer_id ASC NULLS LAST
  `,

  

}

export const queryCompetitionInternalLogic = {
  // Additional internal queries can be added here
  getCompetitionDayAndEventIds: `
    SELECT d.day_id AS competition_day_id, e.event_id AS competition_event_id
  FROM Competitions c
  JOIN CompetitionDays d ON c.comp_id = d.comp_id
  JOIN CompetitionEvent e ON d.day_id = e.day_id
  WHERE c.comp_id = $1
  `,
}

export const buildCompetitionsFilterQueries = (
  conditions: string[],
  limitParamIndex: number,
  offsetParamIndex: number,
) => {
  const whereClause = conditions.length > 0
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  return {
    dataQuery: `
      SELECT
        comp_id,
        title,
        created_on,
        entries_open,
        status,
        starts_on,
        gender,
        meet_type,
        picks_per_event
      FROM Competitions
      ${whereClause}
      ORDER BY starts_on DESC
      LIMIT $${limitParamIndex}
      OFFSET $${offsetParamIndex}
    `,
    countQuery: `
      SELECT COUNT(*)::int AS total_count
      FROM Competitions
      ${whereClause}
    `,
  };
};

export const competitionQueries = {

  // Upsert competition (insert or update on conflict)
  upsertCompetition: `
    INSERT INTO Competitions (comp_id, title, entries_open, status, starts_on, gender, meet_type, picks_per_event)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (comp_id) DO UPDATE SET
      title = EXCLUDED.title,
      entries_open = CASE
        WHEN Competitions.status = 'incomplete' AND EXCLUDED.status = 'open' THEN CURRENT_TIMESTAMP
        ELSE Competitions.entries_open
      END,
      status = EXCLUDED.status,
      starts_on = EXCLUDED.starts_on,
      gender = EXCLUDED.gender,
      meet_type = EXCLUDED.meet_type,
      picks_per_event = EXCLUDED.picks_per_event
    RETURNING comp_id;
  `,
  insertCompetitionDay: `
    INSERT INTO CompetitionDays (day_id, comp_id, day_title, day_order)
    VALUES ($1, $2, $3, $4);
  `,
  upsertCompetitionDay: `
    INSERT INTO CompetitionDays (day_id, comp_id, day_title, day_order)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (day_id) DO UPDATE SET
      comp_id = EXCLUDED.comp_id,
      day_title = EXCLUDED.day_title,
      day_order = EXCLUDED.day_order;
  `,
  insertCompetitionEvent: `
    INSERT INTO CompetitionEvent (event_id, day_id, event_title, event_order)
    VALUES ($1, $2, $3, $4);
  `,
  upsertCompetitionEvent: `
    INSERT INTO CompetitionEvent (event_id, day_id, event_title, event_order)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (event_id) DO UPDATE SET
      day_id = EXCLUDED.day_id,
      event_title = EXCLUDED.event_title,
      event_order = EXCLUDED.event_order;
  `,
  insertSwimmerEntry: `
    INSERT INTO Swimmers (swimmer_id, event_id, swimmer_name, swimmer_time, place_finish)
    VALUES ($1, $2, $3, $4, $5);
  `,
  upsertSwimmerEntry: `
    INSERT INTO Swimmers (swimmer_id, event_id, swimmer_name, swimmer_time, place_finish)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (swimmer_id) DO UPDATE SET
      event_id = EXCLUDED.event_id,
      swimmer_name = EXCLUDED.swimmer_name,
      swimmer_time = EXCLUDED.swimmer_time,
      place_finish = EXCLUDED.place_finish;
  `,
  updateCompetitionSwimmerPlace: `
    UPDATE Swimmers s
    SET place_finish = $3
    FROM CompetitionEvent e
    JOIN CompetitionDays d ON d.day_id = e.day_id
    WHERE s.swimmer_id = $1
      AND s.event_id = $2
      AND e.event_id = $2
      AND s.event_id = e.event_id
      AND d.comp_id = $4
    RETURNING s.swimmer_id;
  `,
  getResultsByCompetition: `
    SELECT
      event_id,
      result_1, swimmer_id_1,
      result_2, swimmer_id_2,
      result_3, swimmer_id_3,
      result_4, swimmer_id_4
    FROM Results
    WHERE competition_id = $1;
  `,
  upsertCompetitionResults: `
    INSERT INTO Results (
      competition_id, event_id,
      result_1, swimmer_id_1,
      result_2, swimmer_id_2,
      result_3, swimmer_id_3,
      result_4, swimmer_id_4
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (competition_id, event_id) DO UPDATE SET
      result_1 = EXCLUDED.result_1,
      swimmer_id_1 = EXCLUDED.swimmer_id_1,
      result_2 = EXCLUDED.result_2,
      swimmer_id_2 = EXCLUDED.swimmer_id_2,
      result_3 = EXCLUDED.result_3,
      swimmer_id_3 = EXCLUDED.swimmer_id_3,
      result_4 = EXCLUDED.result_4,
      swimmer_id_4 = EXCLUDED.swimmer_id_4;
  `,
  recalculateCompetitionScores: `
    UPDATE UserCompetitions uc
    SET total_score = COALESCE((
      SELECT SUM(
        CASE
          WHEN prediction.predicted_place = actual.result_place THEN 3
          ELSE 1
        END
      )::int
      FROM Picks p
      JOIN Results r
        ON r.competition_id = uc.comp_id
        AND r.event_id = p.event_id
      CROSS JOIN LATERAL (
        VALUES
          (p.predicted_winner_id, 1),
          (p.predicted_second_id, 2),
          (p.predicted_third_id, 3),
          (p.predicted_fourth_id, 4)
      ) AS prediction(swimmer_id, predicted_place)
      JOIN LATERAL (
        VALUES
          (r.swimmer_id_1, r.result_1),
          (r.swimmer_id_2, r.result_2),
          (r.swimmer_id_3, r.result_3),
          (r.swimmer_id_4, r.result_4)
      ) AS actual(swimmer_id, result_place)
        ON actual.swimmer_id = prediction.swimmer_id
      WHERE p.user_competition_id = uc.user_competition_id
        AND prediction.swimmer_id IS NOT NULL
    ), 0)
    WHERE uc.comp_id = $1
    RETURNING uc.user_competition_id;
  `,

  // Adds ($3 = 1) or removes ($3 = -1) the points the stored results of the given events award.
  adjustScoresForEvents: `
    UPDATE UserCompetitions uc
    SET total_score = uc.total_score + $3::int * delta.points
    FROM (
      SELECT p.user_competition_id,
        SUM(CASE WHEN prediction.predicted_place = actual.result_place THEN 3 ELSE 1 END)::int AS points
      FROM Picks p
      JOIN Results r
        ON r.competition_id = $1
        AND r.event_id = p.event_id
      CROSS JOIN LATERAL (
        VALUES
          (p.predicted_winner_id, 1),
          (p.predicted_second_id, 2),
          (p.predicted_third_id, 3),
          (p.predicted_fourth_id, 4)
      ) AS prediction(swimmer_id, predicted_place)
      JOIN LATERAL (
        VALUES
          (r.swimmer_id_1, r.result_1),
          (r.swimmer_id_2, r.result_2),
          (r.swimmer_id_3, r.result_3),
          (r.swimmer_id_4, r.result_4)
      ) AS actual(swimmer_id, result_place)
        ON actual.swimmer_id = prediction.swimmer_id
      WHERE r.event_id = ANY($2::int[])
        AND prediction.swimmer_id IS NOT NULL
      GROUP BY p.user_competition_id
    ) delta
    WHERE uc.user_competition_id = delta.user_competition_id
      AND uc.comp_id = $1;
  `,

  // Events that still need results: fewer saved places than min(picks per event, swimmers in the event).
  getIncompleteResultEvents: `
    SELECT e.event_id
    FROM CompetitionEvent e
    JOIN CompetitionDays d ON d.day_id = e.day_id
    JOIN Competitions c ON c.comp_id = d.comp_id
    LEFT JOIN Results r ON r.competition_id = d.comp_id AND r.event_id = e.event_id
    WHERE d.comp_id = $1
      AND (
        SELECT COUNT(*) FROM Swimmers s WHERE s.event_id = e.event_id
      ) > 0
      AND (
        (r.swimmer_id_1 IS NOT NULL)::int + (r.swimmer_id_2 IS NOT NULL)::int +
        (r.swimmer_id_3 IS NOT NULL)::int + (r.swimmer_id_4 IS NOT NULL)::int
      ) < LEAST(
        COALESCE(c.picks_per_event, 4),
        (SELECT COUNT(*) FROM Swimmers s WHERE s.event_id = e.event_id)
      );
  `,

  completeCompetition: `
    UPDATE Competitions SET status = 'completed' WHERE comp_id = $1 RETURNING comp_id;
  `,

  upsertUserCompetitionEntry: `
    INSERT INTO UserCompetitions (public_user_id, comp_id, entry_date, picks_status)
    VALUES ($1, $2, CURRENT_TIMESTAMP, $3)
    ON CONFLICT (public_user_id, comp_id) DO UPDATE SET
      entry_date = CURRENT_TIMESTAMP,
      picks_status = EXCLUDED.picks_status
    RETURNING user_competition_id;
  `,

  lockCompetitionForPicks: `
    WITH locked_competition AS MATERIALIZED (
      SELECT picks_per_event, status, starts_on
      FROM competitions WHERE comp_id = $1 FOR UPDATE
    )
    SELECT picks_per_event, status, starts_on > clock_timestamp() AS entries_not_closed
    FROM locked_competition;
  `,

  upsertPickBySwimmerIds: `
    INSERT INTO Picks (
      user_competition_id,
      event_id,
      predicted_winner_id,
      predicted_second_id,
      predicted_third_id,
      predicted_fourth_id
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (user_competition_id, event_id) DO UPDATE SET
      predicted_winner_id = EXCLUDED.predicted_winner_id,
      predicted_second_id = EXCLUDED.predicted_second_id,
      predicted_third_id = EXCLUDED.predicted_third_id,
      predicted_fourth_id = EXCLUDED.predicted_fourth_id;
  `,

  getEventCompetitionCount: `
    SELECT COUNT(*)::int AS event_count
    FROM CompetitionEvent e
    JOIN CompetitionDays d ON e.day_id = d.day_id
    WHERE e.event_id = $1 AND d.comp_id = $2;
  `,

  getEventSwimmerIdCount: `
    SELECT COUNT(*)::int AS swimmer_count
    FROM Swimmers
    WHERE event_id = $1
      AND swimmer_id = ANY($2::int[]);
  `,

  getUserPicksByCompetition: `
    SELECT
      p.event_id,
      p.predicted_winner_id,
      p.predicted_second_id,
      p.predicted_third_id,
      p.predicted_fourth_id
    FROM Picks p
    JOIN UserCompetitions uc ON p.user_competition_id = uc.user_competition_id
    WHERE uc.comp_id = $1
      AND uc.public_user_id = $2
    ORDER BY p.event_id ASC;
  `,

  getCompetitionsEnteredByUser: `
    SELECT
      c.comp_id,
      c.title,
      c.status,
      c.starts_on,
      uc.entry_date
    FROM UserCompetitions uc
    JOIN Competitions c ON c.comp_id = uc.comp_id
    WHERE uc.public_user_id = $1
    ORDER BY c.starts_on DESC;
  `,

  getOpenCompetitionsEnteredByUser: `
    SELECT
      c.comp_id,
      c.title,
      c.status,
      c.starts_on,
      uc.picks_status
    FROM UserCompetitions uc
    JOIN Competitions c ON c.comp_id = uc.comp_id
    WHERE uc.public_user_id = $1
      AND c.status = 'open'
    ORDER BY c.starts_on ASC;
  `,

  deleteMissingSwimmersForCompetition: `
    DELETE FROM Swimmers s
    USING CompetitionEvent e, CompetitionDays d
    WHERE s.event_id = e.event_id
      AND e.day_id = d.day_id
      AND d.comp_id = $1
      AND NOT (s.swimmer_id = ANY($2::int[]));
  `,

  deleteMissingEventsForCompetition: `
    DELETE FROM CompetitionEvent e
    USING CompetitionDays d
    WHERE e.day_id = d.day_id
      AND d.comp_id = $1
      AND NOT (e.event_id = ANY($2::int[]));
  `,

  deleteMissingDaysForCompetition: `
    DELETE FROM CompetitionDays d
    WHERE d.comp_id = $1
      AND NOT (d.day_id = ANY($2::int[]));
  `,

  getCompetitionMaxID: `
    SELECT MAX(comp_id) + 1 AS max_id FROM Competitions;
  `,

  getCompetitionDaysMaxID: `
    SELECT MAX(day_id) AS max_id FROM CompetitionDays;
  `,

  getCompetitionEventsMaxID: `
    SELECT MAX(event_id) AS max_id FROM CompetitionEvent;
  `,
  getMaxSwimmerID: `
    SELECT MAX(swimmer_id) AS max_id FROM Swimmers;
  `,

};
