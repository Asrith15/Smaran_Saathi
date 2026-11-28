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

All screens work locally without API keys. Demo access opens the workspace without signing in. The following describes standalone demo mode. Admin management and caregiver profile edits update in-memory sample data shared across workspace pages. The caregiver profile includes a fictional Tamil-speaking sample patient. Voice and accessibility choices are recorded as demo preferences. Family details and photos are also held in browser memory for the demo session. Routines and reminders are also session-only. Today uses the patient’s profile timezone. Reminder previews open manually and send no alerts. Activity history records only the activity and play date, with each start counted once. The story library, preferences, and play history are held in memory. Story controls simulate playback without audio. Patient Mode asks for a language on first entry and remembers it in browser local storage. Change language is available on every patient screen. Tamil and English voice examples are available, and untranslated content retains its original language. Voice Companion, activities, stories, family and photo details, routines, and reminders use visible voice simulations without microphone access or sound. Reloading restores the original sample data. Real authentication, voice services, scheduled notifications, and photo file storage are future steps.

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

The frontend and backend can run independently. Neither process requires API keys.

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


## Connected caregiver and patient demo

**Local development only.** These endpoints have no authentication or authorization. Keep Express and Vite on loopback, use fictional data, and avoid publishing the API or exposing the Vite proxy on a public network.

1. Run the PostgreSQL setup, migration, and demo seed commands above.
2. Run `npm run server:dev` and `npm run dev` in separate terminals. Vite forwards `/api` to loopback using `SERVER_PORT` from `.env` (default 3001).
3. Open Caregiver, edit an assigned profile, family member, photo metadata, routine, reminder, activity preference, or custom story, then reload. Open Patient Demo to see the same saved records. Audio and voice interactions remain simulated.

Caregiver shows **Local database** or **Demo mode**. In development the app attempts a database-backed session by default. If the API cannot be reached at startup it uses the standalone demo. An API response reporting a data or database error offers retry, and failures after connection never switch to mock data. Set `VITE_DATA_MODE=demo` before starting Vite to force the standalone demo, or `VITE_DATA_MODE=api` to require the API. Static builds default to standalone demo. An API-mode build requires a same-origin `/api` proxy in a private local environment. Admin remains a separate frontend sandbox. Playback history and standalone edits are session-only. Photo references are metadata; the connected UI displays placeholders and does not upload or fetch image files.

### Local REST reference

Except health and deletes, success responses use `{"data": ...}`. GET and PUT return 200, POST returns 201, and DELETE returns 204 with no body. Errors use `{"error":{"message":"..."}}`. Typical codes are 400 for invalid IDs or bodies, 404 for missing records or non-editable sample stories, 409 for constraint conflicts, 413 for oversized JSON, 503 for a database outage, and 500 for unexpected failures.

| Route | Methods | Data |
| --- | --- | --- |
| `/api/health` | GET | Health JSON described above |
| `/api/demo-context` | GET | `{patientId, caregiver: {id, name, email, active}}` for the seeded local demo |
| `/api/patients` | GET | Patient array, including `caregiverIds` |
| `/api/patients/:patientId` | GET, PUT | `{id, name, age, city, profile}`; PUT accepts the shape returned by GET, with optional or null age |
| `/api/activities` | GET | Catalog array with `id, name, category, description, difficulty, enabled` |
| `/api/patients/:patientId/activity-preferences` | GET, PUT | `{enabled, favorites, categories}`; the first two fields map catalog IDs to booleans |
| `/api/patients/:patientId/story-preferences` | GET, PUT | `{categories, languages, disabled, favorites}`; the last two fields are story ID arrays |

For each collection below, use GET or POST at `/api/patients/:patientId/<collection>`. Use GET, PUT, or DELETE at `/api/patients/:patientId/<collection>/:id`. IDs are UUIDs. POST and PUT accept the fields listed below. PUT replaces editable fields, and item reads return those fields plus the ID. Patient reads for stories include global samples and the patient's custom stories. Only custom stories support PUT and DELETE.

| Collection | JSON fields |
| --- | --- |
| `family` | `name, relationship, preferredName, description, details` |
| `photos` | `album, caption, details, storageRef, familyMemberId`; the last two fields are optional |
| `routines` | `title, description, category, time, recurrence, enabled` |
| `reminders` | Same fields as routines, plus boolean `voice` and `visual` |
| `stories` | `title, content, category, language, minutes, illustration, enabled`; reads also return `sample` |

Schedule time uses `HH:mm` in the patient's timezone. Recurrence is `{"kind":"daily"}`, `{"kind":"weekly","days":["Monday"]}`, or `{"kind":"once","date":"2026-12-01"}`. The patient `profile` contains `preferredName, gender, primaryLanguage, additionalLanguages, timezone, notes, speakingStyle, pace, responseLength, addressStyle, favoriteTopics, avoidTopics, textSize, voiceSpeed, simpleInterface, reducedAnimation, highContrast`.

Example using the seeded patient ID:

```sh
curl http://127.0.0.1:3001/api/patients/20000000-0000-4000-8000-000000000001
curl -X POST http://127.0.0.1:3001/api/patients/20000000-0000-4000-8000-000000000001/family \
  -H 'Content-Type: application/json' \
  -d '{"name":"Example relative","relationship":"Cousin"}'
```

The POST returns 201 with the new `id` and supplied fields under `data`, plus empty strings for omitted descriptive fields.
