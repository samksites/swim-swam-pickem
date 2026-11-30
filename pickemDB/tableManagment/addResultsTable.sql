CREATE TABLE IF NOT EXISTS Results (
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

