export const userPageQueries = {
  stats: `
    SELECT created_on, total_points_scored, competitions_entered, highest_rank
    FROM swimswam_user
    WHERE public_user_id = $1;
  `,
  competitions: `
    SELECT c.comp_id, c.title, c.status, c.starts_on, uc.user_competition_id, uc.total_score
    FROM usercompetitions uc
    JOIN competitions c ON c.comp_id = uc.comp_id
    WHERE uc.public_user_id = $1
    ORDER BY c.starts_on DESC, c.comp_id DESC;
  `,
};
