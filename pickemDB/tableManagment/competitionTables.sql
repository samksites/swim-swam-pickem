-- Schema used by the current competition service payload.
-- The service persists normalized competition data with:
-- title, entries_open, status, starts_on, gender, meet_type, picks_per_event,
-- CompetitionDays(day_title, day_order), CompetitionEvent(event_title, event_order),
-- and Swimmers(swimmer_time as text).

DROP TABLE IF EXISTS Results;
DROP TABLE IF EXISTS Picks;
DROP TABLE IF EXISTS Swimmers;
DROP TABLE IF EXISTS CompetitionEvent;
DROP TABLE IF EXISTS CompetitionDays;
DROP TABLE IF EXISTS UserCompetitions;
DROP TABLE IF EXISTS Competitions;
DROP TABLE IF EXISTS swimswam_user;

CREATE TABLE swimswam_user (
    user_id SERIAL PRIMARY KEY,
    public_user_id INT UNIQUE NOT NULL,
    username VARCHAR(30) NOT NULL UNIQUE,
    email VARCHAR(50) NOT NULL UNIQUE,
    created_on TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    admin BOOLEAN DEFAULT FALSE,
    username_change_locked BOOLEAN NOT NULL DEFAULT FALSE,
    banned BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE Competitions (
    comp_id SERIAL PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    created_on TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    entries_open TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) DEFAULT 'incomplete' CHECK (status IN ('incomplete', 'upcoming', 'open', 'current', 'completed')),
    starts_on TIMESTAMPTZ NOT NULL,
    submitted_entries INT NOT NULL DEFAULT 0 CHECK (submitted_entries >= 0),
    entries_counted_at TIMESTAMP,
    gender CHAR(1) CHECK (gender IN ('M', 'W', 'B')),
    meet_type VARCHAR(3) NOT NULL CHECK (meet_type IN ('SCY', 'SCM', 'LCM')),
    picks_per_event SMALLINT NOT NULL DEFAULT 4 CHECK (picks_per_event BETWEEN 1 AND 4)
);

CREATE TABLE CompetitionDays (
    day_id SERIAL PRIMARY KEY,
    comp_id INT NOT NULL,
    day_title VARCHAR(50) NOT NULL,
    day_order INT NOT NULL,
    FOREIGN KEY (comp_id) REFERENCES Competitions(comp_id) ON DELETE CASCADE,
    UNIQUE(comp_id, day_title)
);

CREATE TABLE CompetitionEvent (
    event_id SERIAL PRIMARY KEY,
    day_id INT NOT NULL,
    event_title VARCHAR(100) NOT NULL,
    event_order INT NOT NULL,
    FOREIGN KEY (day_id) REFERENCES CompetitionDays(day_id) ON DELETE CASCADE,
    UNIQUE(day_id, event_title)
);

CREATE TABLE Swimmers (
    swimmer_id SERIAL PRIMARY KEY,
    event_id INT NOT NULL,
    swimmer_name VARCHAR(100) NOT NULL,
    swimmer_time VARCHAR(20),
    place_finish INT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES CompetitionEvent(event_id) ON DELETE CASCADE,
    UNIQUE(event_id, swimmer_name)
);

CREATE TABLE UserCompetitions (
    user_competition_id SERIAL PRIMARY KEY,
    public_user_id INT NOT NULL,
    comp_id INT NOT NULL,
    entry_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    total_score INT DEFAULT 0,
    picks_status INT NOT NULL DEFAULT -1 CHECK (picks_status IN (-1, 1)),
    FOREIGN KEY (public_user_id) REFERENCES swimswam_user(public_user_id) ON DELETE CASCADE,
    FOREIGN KEY (comp_id) REFERENCES Competitions(comp_id) ON DELETE CASCADE,
    UNIQUE(public_user_id, comp_id)
);

CREATE TABLE Picks (
    pick_id SERIAL PRIMARY KEY,
    user_competition_id INT NOT NULL,
    event_id INT NOT NULL,
    predicted_winner_id INT,
    predicted_second_id INT,
    predicted_third_id INT,
    predicted_fourth_id INT,
    FOREIGN KEY (user_competition_id) REFERENCES UserCompetitions(user_competition_id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES CompetitionEvent(event_id) ON DELETE CASCADE,
    FOREIGN KEY (predicted_winner_id) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (predicted_second_id) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (predicted_third_id) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (predicted_fourth_id) REFERENCES Swimmers(swimmer_id),
    UNIQUE(user_competition_id, event_id)
);

CREATE TABLE Results (
    results_id SERIAL PRIMARY KEY,
    competition_id INT NOT NULL,
    event_id INT NOT NULL,
    result_1 SMALLINT CHECK (result_1 BETWEEN 1 AND 4),
    swimmer_id_1 INT,
    result_2 SMALLINT CHECK (result_2 BETWEEN 1 AND 4),
    swimmer_id_2 INT,
    result_3 SMALLINT CHECK (result_3 BETWEEN 1 AND 4),
    swimmer_id_3 INT,
    result_4 SMALLINT CHECK (result_4 BETWEEN 1 AND 4),
    swimmer_id_4 INT,
    FOREIGN KEY (competition_id) REFERENCES Competitions(comp_id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES CompetitionEvent(event_id) ON DELETE CASCADE,
    FOREIGN KEY (swimmer_id_1) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (swimmer_id_2) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (swimmer_id_3) REFERENCES Swimmers(swimmer_id),
    FOREIGN KEY (swimmer_id_4) REFERENCES Swimmers(swimmer_id),
    UNIQUE(competition_id, event_id)
);