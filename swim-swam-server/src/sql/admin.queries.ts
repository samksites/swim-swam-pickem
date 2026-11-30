export const adminQueries = {
  searchUsersByName: `
    SELECT
      public_user_id AS user_id,
      username,
      admin,
      username_change_locked,
      banned
    FROM swimswam_user
    WHERE username LIKE $1
    ORDER BY username ASC
  `,
  getUserForEdit: `
    SELECT
      public_user_id AS user_id,
      username,
      email,
      admin,
      username_change_locked,
      banned
    FROM swimswam_user
    WHERE public_user_id = $1
  `,
  updateUser: `
    UPDATE swimswam_user
    SET username = $2,
        username_change_locked = $3,
        banned = $4
    WHERE public_user_id = $1
    RETURNING
      public_user_id AS user_id,
      username,
      email,
      admin,
      username_change_locked,
      banned
  `,
  deleteUserSessions: `
    DELETE FROM signed_in_user
    WHERE username = $1
  `,
};
