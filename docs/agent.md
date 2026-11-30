# SmaranSaathi AI agent

The caregiver overview and assigned Patient Mode preview offer voice and text requests. The agent uses a multilingual model with structured tool calls, keeps a short in-memory conversation for follow-up references, and can use authorized saved records or launch existing patient experiences. The manual forms, navigation, and signed-out demo remain available.

## Run locally with fictional data

1. Follow the [local setup](../README.md#manual-backend-and-postgresql-development), migrate and seed a demo database, then bootstrap the demo staff accounts. Use fictional data throughout the database and in every request.
2. Obtain a Sarvam subscription key and save it privately in the server’s ignored `.env`. Set `AGENT_SYNTHETIC_DEMO=true`, `AGENT_PROVIDER=sarvam`, and `SARVAM_API_KEY`. The default `AGENT_MODEL=sarvam-105b-conversations` supports Indian-language and code-mixed chat; Sarvam's V1 API accepts structured function tools for both Sarvam-105B model IDs. The same key enables speech recognition and synthesis. [Sarvam chat completions and model capabilities](https://docs.sarvam.ai/api/token-factory/chat-completions) · [V1 API reference](https://docs.sarvam.ai/api-reference/chat/chat-completions-v1) · [Speech-to-text](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) · [Text-to-speech](https://docs.sarvam.ai/api-reference/text-to-speech/convert)
3. Optionally select `AGENT_PROVIDER=gemini`, set `AGENT_MODEL` to a Gemini model with native function calling, and provide `GEMINI_API_KEY` for language-model requests. Sarvam is still used for microphone speech recognition and spoken replies. Restart the API and open the frontend through localhost. Sign in as the caregiver assigned to the seeded Meena Paati demo patient.
4. Try the agent on the caregiver overview. Open Patient Demo while signed in to use the patient agent, and select the language you want to use. The patient agent API defaults to the saved preferred language when the caller hasn’t selected one.
5. **Start conversation** first obtains microphone permission, plays a localized spoken prompt, then listens for turns until paused. Use **Test microphone** to capture a short phrase locally; the recording is checked for sound and discarded without upload. **Test speaker** plays the same localized voice prompt. The app can confirm browser playback, but only you can confirm that sound is audible from your speakers. A signed-in patient sees an explicit provider-configuration error instead of being silently switched to scripted demo turns; the demo remains an explicit choice. If a provider rejects its key or reaches quota, the agent reports that issue without exposing provider response data.

**Privacy.** The local Compose demo configuration enables the agent only for the fixed seeded patient and still requires a provider key. That ID does not guarantee the records or microphone input are fictional; keep the agent disabled if the seeded record contains real patient data. User speech is sent to Sarvam for transcription, and the transcript plus up to eight recent conversation exchanges are sent to the selected language-model provider. The short context is held in server memory only, scoped to the signed-in session, patient, and role; it expires after 15 minutes of inactivity and is cleared by Stop/logout. Sarvam receives reply text for speech synthesis. Recordings, transcripts, generated replies, and conversation history are not persisted; explicit routine completions, reminder responses, and activity completions are saved as application records in PostgreSQL. Use only fictional input unless the deployment has independently approved its provider data-processing terms and privacy controls. [Sarvam API documentation](https://docs.sarvam.ai/api/token-factory/chat-completions) · [Gemini API terms](https://ai.google.dev/gemini-api/terms)

## What the agent can do

| Caregiver tools | Behavior |
| --- | --- |
| Schedule | Lists routines and reminders, or queries today, tomorrow, a date, or the next item. Creates and edits schedules with daily, weekly, or one-time recurrence. It checks for identical creates and asks for missing fields. Several complete actions can run in one request. Ambiguous schedule entries are queued and clarified one at a time. |
| Patient update | Reads recorded activity completions, reminder responses, and routine occurrences. Routine completion is reported only after the patient marks that routine done; past unmarked and upcoming routines are identified separately. |
| Family, photos, and stories | Lists saved records and proposes creates, edits, and deletes. Photo entries support metadata and links to saved family members. The agent can open the protected file and camera controls, which require device interaction. Shared sample stories are read-only. Images are visible in the authorized gallery and are excluded from model inputs. |
| Profile and activities | Lists supported preferences and the actual activity catalog. Proposes edits to supported patient preferences, preferred language, activity enablement, favorites, and categories. |
| Navigation | Opens an allowed manual section. The Settings destination remains a placeholder. |

| Patient tools | Behavior |
| --- | --- |
| Activities and stories | Selects an enabled activity and starts its existing session. Opens a story in the selected language, starts narration or the built-in preview, and can select a different available story on request. |
| Schedule | Reads the saved next entry in the patient’s timezone and excludes completed reminders from the next-item result. Patients can mark a due routine complete; each completion is stored by routine and local date for caregiver updates. Some saved content retains its original language. |
| Navigation and exit | Opens the family page, schedule, activities, stories, or Voice Companion. Stop and refusal return to Patient Home. Patient tools are read-only. The preview still relies on a caregiver session. Separate authentication for patient devices is outside this update. |

The backend checks assignment and validates every tool call before it uses the existing services. It runs at most six caregiver tools or one patient tool per turn. Only the application’s fixed route events can open pages or sessions. Schedule changes require unambiguous data and show the saved result. Deletes, spoken schedule edits and edits outside the schedule require confirmation with a one-use, server-issued ID that expires after 90 seconds. Follow-up schedule drafts and the most recent correction target expire after two minutes of inactivity, or are cleared by Stop or logout. Ambiguities in non-schedule edits may require restating the full request. Some operational messages are in English. Audio can be blocked by browser autoplay settings, in which case the existing play controls are available.

## Manual check

- Add “Breakfast at 8 AM every day,” then repeat the request and check that you get one entry. Say “Actually, make it 8:30 AM” and verify the same entry changes. Try “Add a walk reminder,” answer the time prompt with “6 in the evening,” then provide recurrence.
- Open Patient Demo after a routine is due, mark it complete, then request today’s patient update from the caregiver agent and verify the routine appears under completed routines. Verify later routines are described as upcoming, not completed.
- Ask to add three daily items with bare clock hours and follow the prompts one at a time. Try “Tomorrow add lunch at 1 PM,” then verify it with “What is scheduled tomorrow?”
- Ask to delete the walk reminder. Cancel once and verify it remains. Ask again, confirm, and verify removal. Change the preferred language to Tamil and verify the confirmation and saved profile. Ask “Open routines.”
- Switch to Patient Demo with English selected. Ask for an activity, play with pictures, request a story and another story, ask what is next, open the family page, and open Voice Companion. Try “Stop” or “I don't want this” and check that playback and navigation stop as expected. With Sarvam configured, repeat a request via **Tap to talk** and **Stop and send**.
- If **Tap to talk** is absent, check Sarvam configuration. If the agent is disabled, check demo mode, assignment, and the Gemini key. If the API returns a provider or quota error, use the manual controls and retry when the provider is available. Check the saved records before retrying a request that timed out or was interrupted.

## Verification

```sh
npm run build
npm run server:build
npm run test:voice
npm run test:agent
```

The HTTP integration test is opt-in. Point it at a **disposable**, migrated and seeded demo database and run `AGENT_TEST_DATABASE=true npm run test:agent`. The test uses PostgreSQL, staff login and assignment checks, the actual agent API, and a stubbed Gemini transport. Browser smoke checks use Chromium with synthetic microphone input and stubbed Gemini and Sarvam responses. Live provider credentials, speech accuracy, and live intent interpretation were outside those checks. No lint script is configured.
