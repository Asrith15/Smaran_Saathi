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
| `/admin/login`, `/admin` | Staff sign-in and admin overview |
| `/caregiver/login`, `/caregiver` | Staff sign-in and assigned-patient overview |
| `/admin/caregivers`, `/admin/patients`, `/admin/system-status` | Caregiver accounts, patient assignments, and demo service status |
| `/caregiver/profile`, `/caregiver/{family,routines,reminders,activities,stories,settings}` | Editable patient profiles, preferences, family members, photo albums, routines, reminders, activity controls and history, story library, and future feature sections |
| `/patient`, `/patient/family`, `/patient/today`, `/patient/activities`, `/patient/stories` | Patient demo, family view, today’s schedule, four playable activities, and stories |
| `/patient/companion` | Simulated voice conversation with example prompts and replies |

No API keys are required. Signed-out Patient Mode uses only fictional sample data. The caregiver profile includes a fictional Tamil-speaking sample patient. Voice and accessibility choices are recorded as demo preferences. Family details and photos are also held in browser memory for the demo session. Routines and reminders are also session-only. Today uses the patient’s profile timezone. Reminder previews open manually and send no alerts. Activity history records only the activity and play date, with each start counted once. The story library, preferences, and play history are held in memory. Story controls simulate playback without audio. Patient Mode asks for a language on first entry and remembers it in browser local storage. Change language is available on every patient screen. Tamil and English voice examples are available, and untranslated content retains its original language. Voice Companion, activities, stories, family and photo details, routines, and reminders use visible voice simulations without microphone access or sound. Session-only demo state resets on reload. Voice services, scheduled notifications, and photo file storage are future steps.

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

The landing page and signed-out Patient Demo can run independently of the backend.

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


## Local staff sign-in and patient demo

1. Start PostgreSQL, then run `npm run db:migrate` and `npm run db:seed`.
2. In the ignored local `.env`, set `AUTH_ALLOW_DEMO_SETUP=true` and choose distinct passwords for `AUTH_DEMO_ADMIN_PASSWORD` and `AUTH_DEMO_CAREGIVER_PASSWORD`. Use at least 12 characters and at most 72 UTF-8 bytes.
3. Run `npm run auth:setup-demo` once. It fills missing password hashes for `admin@example.com` and `ananya@example.com` without overwriting an existing password. Remove the three bootstrap values from `.env` afterward. The command refuses to run with `NODE_ENV=production`.
4. Run `npm run server:dev` and `npm run dev` in separate terminals and open the Vite URL. Sign in on the matching Admin or Caregiver login page. Vite proxies `/api` to loopback using `SERVER_PORT` (default 3001).

Admin can create, edit, or deactivate caregivers, reset their passwords, and update a patient's single assignment through the current UI. Caregivers can read and update assigned patients only. A signed-in caregiver opening Patient Mode sees the seeded demo patient if assigned to them, otherwise their first assigned patient. With no caregiver session or assigned patient, Patient Mode uses fictional bundled content. Voice and audio are simulated. Photo references are metadata and appear as placeholders.

### Session and deployment settings

Passwords use bcrypt. Browser sessions expire after eight hours and use a random cookie whose SHA-256 digest is stored in PostgreSQL. The cookie is host-only, `HttpOnly`, `SameSite=Strict`, and scoped to `/`. Logout revokes the session. Caregiver password changes and deactivation revoke that account's sessions. Login allows 12 attempts per IP per 15 minutes in a single API process.

Write requests, including login and logout, must provide a matching `Origin` header. Loopback HTTP development accepts an origin matching the request host. Set `AUTH_ORIGIN` to the exact browser origin (scheme, host, port if applicable, no trailing slash) for a different origin. HTTPS deployments require that setting and a secure cookie. `AUTH_COOKIE_SECURE=true` enables the Secure attribute and `__Host-` prefix, which are also mandatory when `NODE_ENV=production`. The browser sends cookies over the same-origin API proxy. Authentication tokens are kept out of local storage.

**Local development only.** Review HTTPS and proxy settings, centralized rate limiting for multiple instances, secure account provisioning and recovery, and privacy and audit requirements before deployment. A caregiver session still grants staff access on the same device, so use fictional data for this demo and sign out before leaving a shared device unattended. Separate patient-device authorization is future work.

### Local REST reference

Except health and deletes, success responses use `{"data": ...}`. GET and PUT return 200, POST returns 201, and DELETE returns 204 with no body. Errors use `{"error":{"message":"..."}}`. Typical codes are 400 for invalid input, 401 for missing or invalid sessions, 403 for the wrong role or request origin, 404 for missing or unassigned records, 409 for constraint conflicts, 413 for oversized JSON, 429 for rate-limited login, and 503 for a database outage.

| Route | Methods | Data |
| --- | --- | --- |
| `/api/health` | GET | Health JSON described above |
| `/api/auth/login` | POST | Accepts `{email,password,role}`; sets the cookie and returns a staff profile |
| `/api/auth/session` | GET | Returns `{id,name,email,role,active}` for a valid session |
| `/api/auth/logout` | POST | Revokes the session and clears the cookie; returns 204 |
| `/api/admin/caregivers` | GET, POST | Admin-only list and creation. POST accepts `{name,email,password}` |
| `/api/admin/caregivers/:id` | PUT | Admin-only update of `{name,email,active,password?}` |
| `/api/admin/patients` | GET | Admin-only patient summaries with `caregiverIds` |
| `/api/admin/patients/:id/assignment` | PUT | Admin-only assignment of `{caregiverId}` or `{caregiverId:null}` |
| `/api/patients` | GET | Patient array scoped to the authenticated caregiver |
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

Example after signing in as a caregiver. Replace `COOKIE_JAR` with the path to a private cookie jar created by your local HTTP client. Write requests also need an `Origin` header matching the server origin.

```sh
curl -b "$COOKIE_JAR" http://127.0.0.1:3001/api/patients
```
