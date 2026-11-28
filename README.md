# SmaranSaathi

A voice-first companion for older adults. Built with React, TypeScript, Vite, Tailwind CSS, and React Router.

## Run locally

Use Node.js 22.12 or later.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Use `npm run build` for TypeScript checking and a production build, and `npm run preview` to serve that build locally. Configure production static hosting to serve `index.html` for app routes.

| Route | Experience |
| --- | --- |
| `/` | Landing page and experience selection |
| `/admin/login`, `/admin` | Demo access and admin overview |
| `/caregiver/login`, `/caregiver` | Demo access and assigned-patient overview |
| `/admin/caregivers`, `/admin/patients`, `/admin/system-status` | Caregiver accounts, patient assignments, and demo service status |
| `/caregiver/profile`, `/caregiver/{family,routines,reminders,activities,stories,settings}` | Editable patient profiles, preferences, family members, photo albums, routines, reminders, activity controls and history, story library, and future feature sections |
| `/patient`, `/patient/family`, `/patient/today`, `/patient/activities`, `/patient/stories` | Patient demo, family view, today’s schedule, four playable activities, and stories |
| `/patient/companion` | Simulated voice conversation with example prompts and replies |

All screens work locally without API keys. Demo access opens the workspace without signing in. Admin management and caregiver profile edits update in-memory sample data shared across workspace pages. The caregiver profile includes a fictional Tamil-speaking sample patient. Voice and accessibility choices are recorded as demo preferences. Family details and photos are also held in browser memory for the demo session. Routines and reminders are also session-only. Today uses the patient’s profile timezone. Reminder previews open manually and send no alerts. Activity history records only the activity and play date, with each start counted once. The story library, preferences, and play history are held in memory. Story controls simulate playback without audio. Patient Mode asks for a language on first entry and remembers it in browser local storage. Change language is available on every patient screen. Tamil and English voice examples are available, and untranslated content retains its original language. Voice Companion, activities, stories, family and photo details, routines, and reminders use visible voice simulations without microphone access or sound. Reloading restores the original sample data. Real authentication, patient data, voice services, scheduled notifications, persistent photo storage, and frontend-to-backend data integration are future steps.

Shared design tokens and styles live in `src/styles.css`, reusable UI in `src/ui.tsx`, and routes in `src/main.tsx`.


## Backend and PostgreSQL

Use Node.js 22.12 or later and Docker with the Compose plugin. Run these commands from the repository root.

```sh
npm ci
cp .env.example .env
docker compose up -d --wait postgres
npm run server:dev
```

In another terminal, run `curl -i http://127.0.0.1:3001/api/health`.
A successful database query returns HTTP 200 with `{"status":"ok","database":"connected"}`.
An unavailable database returns HTTP 503 with `{"status":"degraded","database":"unavailable"}`.
The database port is bound to localhost. If it is already in use, change `POSTGRES_PORT` in `.env` before starting Compose.

For compiled execution, run `npm run server:build` and then `npm run server:start`.
Stop the API with Ctrl+C and stop PostgreSQL with `docker compose down`. The named volume retains the local database.

The frontend and backend run independently. The frontend still uses demo data, and neither process requires API keys.

## Database migrations and demo data

With PostgreSQL running, apply the schema and optionally insert the fictional demo records.

```sh
npm run db:migrate
npm run db:seed
```

Migration files live in `server/migrations/`. Add new files with the next zero-padded version. The runner records each file and its checksum in `schema_migrations` and commits schema changes together with the ledger. Keep applied files unchanged. The explicit demo seed uses stable IDs and keeps edits to existing records. Run it only against a local demo database.

To inspect tables and a sample caregiver assignment from the Compose database:

```sh
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT u.name AS caregiver, p.preferred_name AS patient FROM caregiver_patient_assignments a JOIN users u ON u.id = a.caregiver_id JOIN patients p ON p.id = a.patient_id;"'
```

**Optional local reset.** `docker compose down --volumes` permanently removes the selected Compose project's local PostgreSQL data. Confirm the project and back up anything you need before running that command explicitly. Then start PostgreSQL again and rerun the migration and seed commands. Use ordinary `docker compose down` when you only want to stop services.
