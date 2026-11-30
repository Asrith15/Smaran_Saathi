# SmaranSaathi demo runbook

## Before the demo

- Follow the [README setup](../README.md#manual-backend-and-postgresql-development) to install dependencies, start PostgreSQL, migrate, seed, and bootstrap the fictional caregiver account. Keep the database and caregiver password in the ignored local environment file. Run the API and Vite in separate terminals.
- Check `/api/health` for `"database":"connected"`. Run `npm run test:voice`, `npm run build`, and `npm run server:build`.
- Sign in as `caregiver@smaransaathi.demo`. Confirm the login page's demo-fill button populates the fields without submitting. In **Patients**, add a fictional patient and confirm it appears alongside Meena Paati; open each profile to verify patient selection. Confirm Meena Paati’s profile, Kavitha and Arjun, the **Tea in the garden** photo placeholder, the **Afternoon tea** voice reminder, and the story library.
- For live voice, configure the server’s Sarvam key, restart the API, and rehearse from the same browser and microphone you’ll use on stage. Check provider credits, network, input and output volume, and microphone permission. Use fictional utterances. If voice is unavailable, sign out for the built-in voice simulation or use the visual controls in the caregiver preview.
- Check at tablet size. Use the language picker to choose English for the script below or Tamil for a rehearsed Tamil demo. Ensure **Afternoon tea** is still open for the patient's local date. If rehearsal marked it Done, create a fresh fictional reminder or reset the isolated local demo database using the [README reset procedure](../README.md#database-migrations-and-demo-data). Reseeding preserves existing records and reminder state.
- Smoke test one short Companion turn, one activity prompt, story Play/Pause, family readout, and reminder controls. Check that you can stop and return to Patient Home after each. Live voice actions share a per-caregiver limit, so keep rehearsal short or allow the request window to reset.

## Four-minute walkthrough

| Time | What to show |
| --- | --- |
| 0:00–0:30 | Explain how voice and familiar caregiver-curated content help older adults navigate a daily companion. Open Ananya’s workspace and show Meena Paati’s profile and preferences. |
| 0:30–1:00 | Show the family records and **Tea in the garden**, **Afternoon tea** under reminders, the activity preferences, and the Tamil and English stories. |
| 1:00–1:35 | Open Patient Demo, choose English or Tamil, and open Voice Companion. Say a short greeting, play the reply, and stop. |
| 1:35–2:05 | Open **Everyday Objects**, listen to the cup prompt, answer aloud or use activity choices, then leave the activity. |
| 2:05–2:40 | Play **Two Paper Boats** in English or **மல்லிகை மலர்ந்த காலை** in Tamil. Pause, optionally ask a question about the excerpt, and stop playback. |
| 2:40–3:15 | Open **Tea in the garden** in Family & Photos. Ask who joined Meena Paati for tea. The saved detail names Kavitha. Show the metadata placeholder and the option to close voice details. |
| 3:15–4:00 | Use **What’s next?** and open the tea reminder. Choose **Done** or **Remind me later**. Explain that this records today's state and that Later can be reopened manually. Close with large controls, caregiver assignment boundaries, and temporary voice processing. |

## Verification report

Measured locally against an isolated PostgreSQL database with fictional test fixtures. Browser coverage used Chromium and synthetic microphone audio. Sarvam responses were simulated.

The results below are historical for the earlier demo flow. The caregiver-only and multi-patient changes in this update still require a fresh database-backed/browser run; the current automated integration test now covers the new patient-creation and isolation behavior when run against a disposable database.

| Status | Checks |
| --- | --- |
| Passed | Clean migrations and repeat seeding, database health, frontend and backend TypeScript builds, and automated voice and patient authorization regressions. Vite emitted React Router directive warnings and completed the build. |
| Passed | Caregiver login/logout, caregiver-scoped patient access, profile persistence, origin checks, session revocation and expiry, and login rate limiting. |
| Passed | Six-language guest onboarding, persistence, changing language, mobile, tablet and desktop layout, keyboard language selection, visible focus, browser reduced motion, simulated voice, and assigned patient browser flows for Companion, activities, stories, family and schedule. These covered recording, replay or slow speech where supported, exit, permission or provider fallback, family unknown-answer fallback, and reminder CRUD and local-date state. Family photo editing and caregiver story creation were exercised. |
| Passed | Synthetic server-only key absent from the built frontend. Local environment files are Git-ignored. Review of runtime logs, migrations, browser storage and voice routes found no app persistence path for audio, transcripts, questions or generated replies. Browser storage holds the language selection. |
| Failed | A historical pre-auth integration script expected anonymous `/api/demo-context` access. The current build returned 401 as intended. The first auth API run shared the browser test’s login budget and got 429 earlier than expected. The same auth checks passed on an isolated API process. |
| Not run | Live Sarvam, physical microphone/audio quality, and spoken accuracy across all six languages because a live key and presentation hardware were unavailable. No lint script is configured. Full screen-reader and contrast audits, complete family/photo CRUD in the signed-in UI, and exhaustive browser/device coverage remain unverified. |

## Remaining risks, in priority order

1. **Live service and speech quality.** Voice depends on Sarvam, microphone permission and network availability. Rehearse the configured language and account on the presentation device. Malayalam uses a multilingual speaker. Some patient interface text remains English.
2. **Privacy and model output.** Assigned Patient Mode runs within a caregiver session. Use fictional data and sign out on shared devices. Sarvam receives audio and the text needed for each request. Family answers are validated against saved text. Story discussion is prompted to use the current excerpt and can still produce an unsupported statement. Use narration when exact wording is important.
3. **Reminders and photos.** The schedule uses the patient’s timezone. Reminder state persists per local date, with Later available for manual reopening. Background delivery and photo file storage are outside this demo.
4. **Accessibility.** Patient Mode honors reduced motion. Text size, high contrast, and simple-interface flags are saved caregiver preferences awaiting corresponding patient layout behavior. Browser zoom remains available.
