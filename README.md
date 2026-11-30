# swim-swam-pickem
This repo is for recreating the swim swam pickem game

The navigation menu is available on every page. Search competitions lists
published upcoming, open, live, and completed competitions; incomplete drafts
are excluded. Open competitions can be entered when signed in, and live and
completed competitions link to their public overviews.

## Local development processes

Install the dependencies in both `swim-swam-server/` and `swim-swam-front-end/`
first. From the repository root, run `./server.cjs` to build the maintenance
worker and start or restart both the API (with nodemon) and the worker. Run
`./frontend.cjs start` or `./frontend.cjs stop` to control the Vite frontend.
The frontend uses Vite's default port, 5173, and fails if it is occupied.

These commands only manage processes they started, not processes launched
manually or by another process manager. Logs and process records are stored in
`.local-processes/`. The worker uses the server's environment and `.env` file;
make sure its database configuration and `DB_PASSWORD` are set before starting.
The worker runs its maintenance jobs immediately on startup.

## User lifetime statistics

After creating the user and competition tables, apply
`pickemDB/tableManagment/addLifetimeStats.sql` to install and backfill the
lifetime statistics fields and their update triggers. The migration is also
needed when upgrading an existing database. It records all entered
competitions and their total scores; highest rank is the best competition rank
in a completed competition, with tied scores sharing a rank. The highest rank
is null until the user has entered a completed competition. Updates to entries,
scores, and competition statuses acquire a shared transaction-level advisory
lock to serialize statistics refreshes.

## Competition overview

Competition start times also close entries and are entered and displayed in
Eastern Time (America/New_York, including daylight saving time). Ambiguous or
nonexistent daylight-saving transition times must be changed to another time.
Stop the API and worker and back up the database before applying
`pickemDB/tableManagment/competitionEasternTime.sql` to an existing database,
then restart them with the updated code. For example:

```sh
psql -v ON_ERROR_STOP=1 -d DATABASE_NAME -f pickemDB/tableManagment/competitionEasternTime.sql
```

The migration interprets existing opening and start times as Eastern local
times and converts them to time-zone-aware timestamps. Existing opening
schedules are preserved. New competitions open when submitted.

Apply `pickemDB/tableManagment/addSubmittedEntries.sql` after the competition
and picks-status tables have been created. It snapshots the number of complete
entries (`picks_status = 1`) when a competition becomes current or completed;
existing live and completed competitions are backfilled during the migration.
The count remains fixed after that transition. Pick saves are accepted only
while the competition is open and before `starts_on`. Overview rankings use
all competition entries, with equal scores sharing a rank, and do not include
entries from other competitions. Anyone, including signed-out visitors, can
open an entrant's read-only picks and event scores from the rankings once the
competition is current or completed. Picks are not exposed through this view
before the competition becomes current.

## Maintenance worker

Run the API and maintenance worker as separate processes. From `swim-swam-server/`,
run `npm run build:worker` followed by `npm run worker` (or `npm run worker:dev`
during development). The worker code and tests live in `cron-process/`; it uses
the server's shared database service, dependencies, configuration, and `DB_PASSWORD`.
It must be kept running by the deployment process manager.

Both jobs run on startup to catch up after downtime. Every five minutes, the
worker deletes sessions whose last activity was more than ten minutes ago.
Every hour, it moves upcoming competitions to open when `entries_open` has
passed, and open competitions to current when `starts_on` has passed. An
upcoming competition whose opening and start times have both passed becomes
current in the same run. Other statuses, including completed, are not changed.
Jobs log their results and failures, and retry on the next interval.

Run `npm run test:maintenance` from `swim-swam-server/` to test the jobs and
schedules. The database test uses temporary tables in a rolled-back transaction
and requires a configured database connection and permission to create temp
tables; it does not modify existing session or competition rows.

Session cleanup can sign users out before the current browser inactivity
warning's four-minute countdown ends. A scheduler also does not enforce the
exact expiry or entry deadline between runs; those checks belong in the
request-handling paths.
