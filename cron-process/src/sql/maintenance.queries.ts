export const maintenanceQueries = {
  removeStaleSessions: `
    DELETE FROM signed_in_user
    WHERE last_active < CURRENT_TIMESTAMP - INTERVAL '10 minutes';
  `,

  updateCompetitionStatuses: `
    UPDATE Competitions
    SET status = CASE
      WHEN starts_on <= CURRENT_TIMESTAMP THEN 'current'
      ELSE 'open'
    END
    WHERE (status = 'upcoming' AND entries_open <= CURRENT_TIMESTAMP)
       OR (status = 'open' AND starts_on <= CURRENT_TIMESTAMP);
  `,
};
