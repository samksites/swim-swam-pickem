DROP TABLE IF EXISTS swimswam_user;

CREATE TABLE swimswam_user (
    user_id SERIAL PRIMARY KEY,
    public_user_id INT UNIQUE NOT NULL,
    username VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(50) NOT NULL UNIQUE,
    created_on TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    admin BOOLEAN DEFAULT FALSE,
    username_change_locked BOOLEAN NOT NULL DEFAULT FALSE,
    banned BOOLEAN NOT NULL DEFAULT FALSE,
    total_points_scored BIGINT NOT NULL DEFAULT 0,
    competitions_entered BIGINT NOT NULL DEFAULT 0,
    highest_rank BIGINT,
    google_sub VARCHAR(255) UNIQUE,
    hashed_password VARCHAR(255)
);