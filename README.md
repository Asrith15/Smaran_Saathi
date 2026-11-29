# SmaranSaathi

A voice-first companion for older adults. Built with React, TypeScript, Vite, Tailwind CSS, and React Router.

The [demo runbook](docs/demo.md) includes the 4-minute walkthrough, verification results, and remaining limitations.

## One-command Docker demo

Install Docker Desktop and make sure its Docker Compose plugin is available. From the repository root, start the complete app:

```sh
docker compose up --build
```

The first start downloads the Node.js, PostgreSQL, and Nginx images and the npm packages, so it needs an internet connection and can take several minutes. No host Node.js, Python, PostgreSQL, account registration, database setup, or `.env` file is needed. Open **http://localhost:8080** after the `web` service is healthy. The app and API are bound to loopback; PostgreSQL is not published to the host.

| Login page | Demo email | Password |
| --- | --- | --- |
| `/admin/login` | `admin@smaransaathi.demo` | `Admin@123` |
| `/caregiver/login` | `caregiver@smaransaathi.demo` | `Caregiver@123` |

Each login page displays **Use Demo Credentials**. Local voice entry is optional and uses Sarvam and Gemini for language selection and sign-in requests. Enable it by following the [voice-first access guide](docs/voice-access.md). Passwords and passkey responses go only to the authentication API.

Patient Demo is available from the home page and uses fictional sample records. PostgreSQL records and uploaded family photos are retained in Docker named volumes across ordinary restarts. Stop the app with `docker compose down` and restart it with `docker compose up -d`. **Do not use `docker compose down --volumes` for a routine restart**; deleting volumes permanently removes demo records, edits, reminders, sessions, and photos.

The voice/agent integrations need their own valid provider keys for live AI; leaving `SARVAM_API_KEY` or `GEMINI_API_KEY` unset does not prevent startup or disable non-AI app features. The app does not fabricate AI responses. To optionally provide keys or change local ports/settings, copy `.env.example` to `.env` and edit it. Troubleshoot startup with `docker compose ps` and `docker compose logs backend postgres web`; change `WEB_PORT` in `.env` if port 8080 is already occupied. Production deployments must disable evaluation mode, use a unique PostgreSQL password, set an exact HTTPS `AUTH_ORIGIN`, and provide secure deployment configuration; the public demo accounts are refused in production.

## AI agent

Open the caregiver overview or the assigned Patient Mode preview to use the role-aware multilingual agent. Sarvam provides speech recognition, the conversational language model, and speech synthesis by default; Gemini remains an optional language-model provider. Follow the [agent setup and test guide](docs/agent.md) for server-only keys, supported actions, and the fictional-data requirement.

For evaluator voice entry, device sign-in, protected photo storage, and the remaining voice coverage, see the [voice-first access guide](docs/voice-access.md).

See the [multilingual guide](docs/multilingual.md) for language preferences, contextual family requests, and the translation audit. The [intelligent navigation guide](docs/intelligent-navigation.md) covers spoken forms, permissions, and test workflows.

## Run from source for development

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
| `/caregiver/profile`, `/caregiver/{family,routines,reminders,activities,stories,settings}` | Editable patient and caregiver profiles, family members, photo albums, routines, reminders, persistent activity history, story library, and sign-in security |
| `/patient`, `/patient/family`, `/patient/today`, `/patient/activities`, `/patient/stories` | Patient demo, family view, today’s schedule, four playable activities, and stories |
| `/patient/companion` | Sarvam voice for an assigned patient preview, with a standalone simulation |

The standalone, signed-out demo needs no API keys and uses fictional sample data held in browser memory. Staff-authenticated caregiver changes persist in PostgreSQL: patient details include date of birth, contact and emergency contacts, profile photos, preferences, family and album photos, schedules, stories, activity settings, and activity history; caregiver settings include contact details and a profile photo. Uploaded images are validated and stored with the records. PostgreSQL notifications and an authenticated server-sent event stream refresh connected workspaces when an assigned patient or caregiver profile changes. Concurrent profile edits use version checks and reject stale saves rather than silently overwriting them. Reminders open manually and send no scheduled alerts. Voice and agent actions need configured provider keys; other caregiver features work without them.

Patient Mode asks for a language on first entry and remembers it in browser local storage. The Companion, activities, stories, family details, and schedule readouts can use the configured voice services for an assigned patient preview. Scheduled notifications and background reminder delivery are not implemented.

Shared design tokens and styles live in `src/styles.css`, reusable UI in `src/ui.tsx`, and routes in `src/main.tsx`.


## Manual backend and PostgreSQL development

Use Node.js 22.12 or later and Docker with the Compose plugin. Run these commands from the repository root.

```sh
npm ci
cp .env.example .env
# Choose a local POSTGRES_PASSWORD and POSTGRES_PORT in .env before continuing.
docker compose -f compose.yaml -f - up -d --wait postgres <<'YAML'
services:
  postgres:
    ports:
      - "127.0.0.1:${POSTGRES_PORT:-5432}:5432"
YAML
npm run server:dev
```

In another terminal, run `curl -i http://127.0.0.1:3001/api/health`.
A successful database query returns HTTP 200 with `{"status":"ok","database":"connected"}`.
An unavailable database returns HTTP 503 with `{"status":"degraded","database":"unavailable"}`.
The development override publishes the database on localhost. If that port is already in use, change `POSTGRES_PORT` in `.env` before starting Compose.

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

**Optional local reset.** `docker compose down --volumes` permanently removes the selected Compose project's local PostgreSQL data. Confirm the project and back up anything you need before running that command explicitly. Then start PostgreSQL again and rerun the migration and seed commands. Use ordinary `docker compose down` when you only want to stop services. After a full reset, rerun staff bootstrap. To reset the guest language, clear site data or use a fresh browser profile.


## Manual local staff sign-in and patient demo

1. Start PostgreSQL, then run `npm run db:migrate` and `npm run db:seed`.
2. In a local-only `.env`, set `EVALUATION_MODE=true` and `AUTH_ALLOW_DEMO_SETUP=true`, then configure demo passwords. The explicit local setup hashes passwords and fills only missing demo-account hashes; it never replaces an existing password and refuses to run with `NODE_ENV=production`.
3. Run `npm run auth:setup-demo`.
4. Run `npm run server:dev` and `npm run dev` in separate terminals and open the Vite URL. Sign in on the matching Admin or Caregiver login page. Vite proxies `/api` to loopback using `SERVER_PORT` (default 3001).

Admin can create, edit, or deactivate caregivers, reset their passwords, and update a patient's single assignment through the current UI. Caregivers can read and update assigned patients only. A signed-in caregiver opening Patient Mode sees the seeded demo patient if assigned to them, otherwise their first assigned patient. With no caregiver session or assigned patient, Patient Mode uses fictional bundled content. The Companion, activities, stories, and Family & Photos can use live voice after server-side Sarvam setup. Assigned caregivers can upload and replace family images in PostgreSQL. Records without an uploaded image show a placeholder.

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


## Sarvam Companion local smoke test

1. Obtain a subscription key from [Sarvam AI Dashboard](https://dashboard.sarvam.ai/). Set `SARVAM_API_KEY` in the ignored server `.env` at the repository root, then restart `npm run server:dev`. Keep the key out of client environment variables.
2. Set up the local staff accounts and patient seed as described above. Open Vite on localhost, sign in as the assigned caregiver, then open Patient Demo → Voice Companion. Browsers require localhost or HTTPS for microphone access and AudioWorklet support.
3. Choose a patient language. Tap **Tap to talk**, allow microphone access, say a short fictional greeting, then tap **Stop and send**. Check the transcript and reply, replay the audio, try **Speak slower**, and stop playback. If the browser blocks autoplay, **Repeat response** can start playback manually.
4. Run `npm run test:voice` for mocked contract and safety checks. It uses synthetic audio in memory and spends no credits. Without a server key, or when signed out, the Companion offers the simulated voice demo.

The Companion calls Sarvam's [STT REST API](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) with `saaras:v4` in `transcribe` mode, sends the text to [chat completions v1](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b#conversational-variant) using `sarvam-105b-conversations`, and returns WAV from [Bulbul v4 Flash REST](https://docs.sarvam.ai/api-reference/text-to-speech/convert). The chat variant has the same Indian-language coverage as Sarvam-105B. The following language codes and speakers follow the [Saaras language list](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras#language-support), [Bulbul model coverage](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul#language-support) and [voice catalog](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/voices#bulbul-v4-flash-voices).

| Selected language | STT/TTS code | v4 Flash speaker |
| --- | --- | --- |
| Tamil | `ta-IN` | `gokul_ta_narration` |
| English | `en-IN` | `simran_en_conversation` |
| Hindi | `hi-IN` | `ritu_hi_customer_warm` |
| Telugu | `te-IN` | `kavitha_te_conversation` |
| Kannada | `kn-IN` | `chaitra_kn_conversation` |
| Malayalam | `ml-IN` | `simran_en_conversation` (multilingual synthesis; the catalog has no dedicated Malayalam persona) |
| Bengali | `bn-IN` | `simran_en_conversation` (multilingual synthesis) |

All voice routes require a current caregiver session, the requested patient assignment, and the existing origin check on writes.

| Route | Request and response |
| --- | --- |
| `GET /api/patients/:patientId/voice` | Returns `{data:{available}}`, based on server configuration. |
| `POST /api/patients/:patientId/voice/turn?language=Tamil&pace=gentle` | Raw `audio/wav` body. Returns `{data:{transcript,reply,audio,replay}}`. Audio contains `mimeType` and `base64`, or is null if synthesis fails. |
| `POST /api/patients/:patientId/voice/replay` | JSON `{replay,pace}`. Returns `{data:{audio}}`. This explicitly regenerates audio for that signed reply. Ordinary repeat plays cached audio locally when available. |

The server accepts canonical mono PCM16 WAV at 16 kHz, from 0.25 to 15 seconds (up to 480,044 bytes). Pace options are `normal` (1.0), `gentle` (0.9), and `slow` (0.8). Replay grants expire after ten minutes and become invalid on server restart. Invalid clips and grants return 400; oversized bodies 413; wrong media types 415; no speech 422; a missing key 503; upstream STT/chat failure 502. A synthesis failure leaves the reply readable. No other language is substituted. The local API limits voice writes to 12 per caregiver per 15 minutes and one active provider operation per caregiver, with bounded timeouts and no automatic upstream retries.

Audio and text are sent to Sarvam for processing. The chat request includes only the current transcript and an optional caregiver-configured preferred name. The app keeps the current turn in memory and does not write recordings, transcripts, or generated replies to its database, files, or logs. Provider handling is subject to Sarvam's terms. Safety handling redirects medical questions to a caregiver and emergencies to a caregiver or local emergency services. This remains a local preview, with no standalone authorization for a patient device.


### Sarvam Activities local smoke test

In the same signed-in caregiver preview, open **Patient Demo → Try an activity**. Picture Matching, Story Completion, Everyday Objects, and Gentle Recall each have two short spoken prompts in Tamil, English, Hindi, Telugu, Kannada, Malayalam, and Bengali. They use the same Sarvam models and language/voice mappings as the Companion.

1. Choose **Everyday Objects → Start activity** to hear the first prompt. Tap **Tap to talk**, say how someone could use a cup, then tap **Stop and send**.
2. Listen to the reply and choose **Next prompt** for the umbrella. An unclear answer offers a gentle option to repeat the prompt or move on.
3. Try **Repeat prompt** (cached locally when available), **Speak slower**, **Stop speaking**, and **Stop activity**. **Use activity choices** opens the existing visual activity. It also remains available when the microphone or voice service is unavailable. Signed-out users and setups without a key go directly to the existing choices.

`POST /api/patients/:patientId/voice/activity-prompt` accepts JSON `{activity,round,language,pace}` and returns `{data:{audio}}`. The existing `/voice/turn` accepts the additional query parameters `activity` and `round` and returns `{data:{reply,audio}}` for an activity turn. Rounds are numbered 0 and 1. Both routes require the caregiver's assignment and an enabled activity. Only built-in prompt IDs are accepted. Each new prompt or utterance is initiated by the user and shares the Companion limits. Activity turns do not return the transcript, use patient profile details, or add anything to saved history beyond the existing session-only activity identifier and date. Temporary audio and reply state are released on exit.


### Sarvam Stories local smoke test

With the same server-side Sarvam key and assigned caregiver session, open **Patient Demo → Choose a story**. Choose a story in the selected patient language. For example, choose English and open **Two Paper Boats**, or choose Tamil and open **மல்லிகை மலர்ந்த காலை**. Tap **Play**, then try **Pause**, **Resume**, **Repeat section**, **Repeat story**, **Speak slower**, and **Stop**. On a longer story, the next section begins after the current audio ends. While paused or after the story ends, **Ask about this story** offers optional voice discussion. Story text stays available under **Read story text**.

Custom and sample stories use the saved wording and language. The seven patient languages use the Bulbul v4 Flash speaker mappings above. When the selected patient language differs from the story's saved language, the player shows a notice in the selected language and can speak that notice. The patient can read the original story, choose another, or explicitly change their language. Story text is never automatically translated or narrated in a different language. Signed-out and unconfigured sessions retain the simulated player.

- `POST /api/patients/:patientId/voice/story-narration` accepts JSON `{storyId,section,language,pace}`. It returns `{data:{audio,unavailable}}`. The section is zero-based. Each request synthesizes at most 1,800 characters of saved story text as MP3. A language mismatch synthesizes only the spoken notice and sets `unavailable` to true.
- `POST /api/patients/:patientId/voice/turn` accepts the same short WAV input as the Companion, with `storyId` and `section` alongside the existing `language` and `pace` query parameters. It returns `{data:{reply,audio}}`. The discussion uses the transcript and the current excerpt, without patient profile context.

Both routes require the assigned caregiver session, a story available to that patient, and the existing origin check. Narration allows 24 synthesis requests per caregiver per 15 minutes. The browser keeps up to five sections in memory for replay. Slower narration uses local playback speed with no extra synthesis call. The next section is fetched only while playback continues. Recorded discussions, replies, and audio are never persisted by the app. The existing session-only story title history is the only play record. Sarvam receives story excerpts or discussion recordings when requested.


### Sarvam Family & Photos local smoke test

Use the same server-side Sarvam key and sign in as the assigned caregiver. Open **Patient Demo → See my family**, then select **Open voice details** on a member or photo. Use **Hear family details** or **Hear photo details**, ask a question aloud, and tap **Stop and send**. Try a question about a saved fact and one about a fact the caregiver did not enter. The app can speak the saved fact or say the information is unavailable. **Repeat response** replays cached audio and **Speak slower** adjusts playback locally. Stop, close the voice details, or leave the page at any time.

The selected language determines the Sarvam voice and spoken labels for all seven configured languages. Names, captions, and details remain in the wording entered by the caregiver. The app does not translate them. If voice playback fails, the saved text remains available. Records with uploaded images render them only in the authorized gallery. The voice service receives no image, storage reference, linked-person ID, or patient profile.

- `POST /api/patients/:patientId/voice/family-details` accepts JSON `{familyType,familyId,language,pace}`, where the type is `member` or `photo`. It reads back only fields saved on that record.
- `POST /api/patients/:patientId/voice/turn` also accepts `familyType` and `familyId` alongside `language` and `pace` for a short WAV question. The model can select a whole saved field or a complete sentence from it. The server checks that selection and produces the reply from the saved text or a localized missing-information message. Provider input is limited to the current question and the selected record's voice fields.
- Both routes return `{data:{reply,audio}}` and require the assigned caregiver session and origin check. The record must belong to the same patient. Voice requests share the Companion limits. Audio may be null when synthesis is unavailable.

The app clears its temporary audio and answer when the voice panel closes and does not persist questions, transcripts, replies, or audio. Signed-out sessions and setups without a Sarvam key continue to use the existing simulation.


### Sarvam Routines & Reminders local smoke test

Run `npm run db:migrate` to add the patient-local reminder occurrence table. With the server Sarvam key and an assigned caregiver session, create a visual reminder with **Voice reminder** enabled. Open **Patient Demo → See my schedule**. Under **Schedule voice**, ask **“What’s next?”** or **“Today’s routine”**. The voice controls show example phrases in the selected language, and the buttons provide the same readouts. The next activity is the first still ahead today in the patient’s configured timezone. Readouts use the saved titles and times and read at most ten activities. Saved wording is retained, while the selected language determines the voice and spoken labels.

Open a reminder from the list to hear it. **Done** saves that occurrence for the patient’s local date. **Remind me later** moves it to **Later**, where it can be reopened manually that day. There is no background scheduler, delivery timer, push notification, or future alert. **Repeat** replays the active reminder. The microphone accepts the displayed short phrases and the server leaves the state unchanged on unclear or negated answers. Caregiver voice and visual settings are respected. Disabled and expired one-time reminders are excluded. Visual-only reminders keep button controls without speech, and a voice-only reminder has no automatic delivery.

- `GET /api/patients/:patientId/schedule/reminders` returns today’s local date and eligible reminder occurrences.
- `POST /api/patients/:patientId/schedule/reminder-state` accepts `{reminderId,date,state}`. State is `done` or `later`. A reminder can have only one state per local date. Done is terminal for that occurrence.
- `POST /api/patients/:patientId/voice/schedule-readout` accepts `{mode,language,pace,reminderId?,date?}` and returns `{data:{reply,audio}}`. Modes are `today`, `next`, and `reminder`. The reminder mode requires the ID and current local date.
- `POST /api/patients/:patientId/voice/turn` accepts `schedule=routine` or `schedule=reminder` in addition to the existing PCM WAV audio and language options. Reminder turns require `reminderId` and `date`. Replies include audio when available and the saved reminder state when applicable.

All routes require the caregiver’s existing patient assignment and same-origin write protection. Voice uses the existing Sarvam models and seven configured language/speaker mappings. Text controls and reminder state work with a configured backend even when Sarvam is off. Signed-out use retains the fictional demo. The database stores only the local-date reminder state, with no audio, questions, transcripts, or generated replies.
