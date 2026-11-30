BEGIN;

TRUNCATE TABLE
	Picks,
	Results,
	Swimmers,
	CompetitionEvent,
	CompetitionDays,
	UserCompetitions,
	Competitions
RESTART IDENTITY;

COMMIT;
