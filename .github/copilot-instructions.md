# Copilot instructions for `swim-swam-pickem`

## Repository layout and architecture

- `swim-swam-front-end/` is the React 19 + TypeScript + Vite client. `src/App.tsx` owns the route map; pages compose reusable UI components, API calls live in `src/services/`, and cross-page state uses Zustand stores with Immer.
- `swim-swam-server/` is the Express + TypeScript API. `src/index.ts` mounts `/api/auth`, `/api/competitions`, and `/api/admin`; routes validate requests and shape responses, services contain business rules and transaction orchestration, and `src/sql/` contains parameterized PostgreSQL query constants.
- `cron-process/` is a separate TypeScript maintenance worker compiled into `swim-swam-server/dist/cron-worker/`. It imports the server's database service and logger, runs cleanup/status jobs immediately at startup, then schedules them every five minutes and every hour.
- `pickemDB/` contains PostgreSQL schema scripts, incremental migrations, sample data, and test queries. There is no ORM migration layer; schema changes must be represented by SQL scripts and applied deliberately.
- The database is the shared boundary between the API and worker. `swim-swam-server/src/services/dbService.ts` owns the `pg` pool and transaction helpers. Multi-step writes should use a checked-out client with explicit `BEGIN`/`COMMIT`/`ROLLBACK`.

## Build, test, and lint commands

Install dependencies once in both packages:

```sh
cd swim-swam-server && npm install
cd ../swim-swam-front-end && npm install
```

From `swim-swam-front-end/`:

```sh
npm run dev       # Vite development server
npm run build     # TypeScript project build plus Vite production build
npm run lint      # ESLint
```

From `swim-swam-server/`:

```sh
npm run dev             # ts-node API
npm run dev:watch       # nodemon API
npm run build           # compile server TypeScript to dist/
npm run build:worker    # compile cron-process into dist/cron-worker/
npm run worker:dev      # run the worker directly through ts-node
npm run test:maintenance
```

`npm run test:maintenance` builds the worker and runs its Node test file. It requires a configured PostgreSQL connection because one test creates temporary tables:

```sh
cd swim-swam-server
npm run build:worker
node --test ../cron-process/tests/maintenance.test.js
node --test --test-name-pattern="jobs run at startup" ../cron-process/tests/maintenance.test.js
```

The server tests use Node's built-in test runner and generally require the server build first. Database-backed tests require `DB_PASSWORD` and access to the configured PostgreSQL database; they use temporary schemas/tables or transactions where noted:

```sh
cd swim-swam-server
npm run build
node --test tests/competition-page-route.test.js
node --test tests/competition-page.test.js
node --test --test-name-pattern="public search" tests/competition-page-route.test.js
```

From the repository root, the process-manager tests can be run without the application database:

```sh
node --test tests/process-scripts.test.cjs
```

For local development, `./server.cjs` builds the worker and starts/restarts the API and worker. `./frontend.cjs start` and `./frontend.cjs stop` manage the Vite process on strict port 5173. These scripts only manage processes recorded in `.local-processes/`; inspect the corresponding logs there when startup fails.

## Application conventions

- API responses use the `{ success, message, data, error? }` envelope. Keep new frontend requests in the appropriate API service and preserve the service parser's explicit failure for non-JSON or unsuccessful responses.
- Authentication is cookie-based. The server supports signed session tokens and database-backed password sessions; frontend authenticated requests use `credentials: 'include'`. Do not replace cookie handling with local storage.
- Admin routes use `extractUserId` followed by `requireAdmin`; preserve that middleware boundary for new admin endpoints. Public competition overview and entry-pick endpoints must not expose data for competitions before `current`.
- Competition statuses are `incomplete`, `upcoming`, `open`, `current`, and `completed`. Search excludes `incomplete`; the worker advances eligible `upcoming`/`open` competitions, while request handlers still enforce exact entry deadlines.
- Competition start times are parsed and displayed as Eastern Time (`America/New_York`) with daylight-saving validation. Use the existing Eastern-time helpers instead of parsing these values as the machine's local time.
- Frontend editor data uses string IDs and `-1` for unsaved days/events/swimmers. The server normalizes those payloads to numeric persisted IDs and maps frontend values (`m`/`w`/`c`, `scy`/`scm`/`lcm`) to database values (`M`/`W`/`B`, `SCY`/`SCM`/`LCM`).
- Query SQL is kept in `swim-swam-server/src/sql/` and uses PostgreSQL placeholders (`$1`, `$2`, ...). Add business validation in the service layer, not by concatenating SQL or duplicating query strings in routes.
- Competition saves, result updates, score recalculation, submitted-entry snapshots, and lifetime statistics are coupled database behavior. Check the relevant SQL migration and existing transaction/locking logic before changing one of these paths.
- Use the existing TypeScript aliases and strict compiler settings in the frontend (`@/*` maps to `src/*`). Reuse existing UI primitives and Tailwind utility conventions rather than introducing a second component or styling system.

## Database setup and migrations

Copy the relevant `.env.example` files before running the API or worker. The server reads database connection details from `src/config/config.json` and the password from `DB_PASSWORD`; authentication also uses session/Google configuration from environment variables.

Create the base tables with the scripts in `pickemDB/tableManagment/`, then apply feature migrations required by the current code, including `addPicksStatus.sql`, `addLifetimeStats.sql`, `competitionEasternTime.sql`, and `addSubmittedEntries.sql` as applicable to the database's existing state. Back up the database and stop the API/worker before applying the Eastern-time migration. The helper `swim-swam-server/scripts/run-competition-tables.sh` can run the competition table setup using the configured environment.
