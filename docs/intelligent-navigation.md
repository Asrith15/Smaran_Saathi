# Intelligent voice navigation

The shared registry maps patient and caregiver module identifiers to the application’s real routes. The agent exposes each role’s permitted modules and tools to Gemini. The server validates tool inputs and checks the patient assignment before reading or changing PostgreSQL records. The browser resolves returned events against the same route allow-list. The model receives neither raw routes to execute nor direct database access.

Try the existing [voice setup](voice-access.md) with fictional records. Start a conversation or use the microphone for individual turns. The current preview still requires a caregiver session and the assigned synthetic patient.

## Example workflows

- **Patient.** Ask to see a family member or say you miss them. If several people match, name the person. Ask for their photos or to hear their saved details. Ask what is planned today or about the time of a medication reminder. The agent opens Today and reads the matching saved schedule. It leaves medication instructions unchanged. Ask for your name to hear the saved name without leaving the current page.
- **Patient activity.** Express boredom to get a suggestion. Agree to start it, or decline to stay where you are. When a game or story starts, its own audio controls take over. Ask for help if you feel unwell. The assistant can display dial links for saved, valid caregiver contacts or say to seek local emergency assistance. The user initiates any call.
- **Caregiver profile.** Ask to replace the patient's photograph. The agent opens the assigned profile at the photo controls. Use the device camera or file picker and save. Ask to update an emergency contact's number. The assistant asks which contact or for the new number as needed, displays the change for confirmation, and saves it through the existing profile service. It refuses stale profile versions.
- **Caregiver reminders.** Ask to add a reminder without supplying details. The assistant opens Reminders, collects a name, time and recurrence in separate turns, and shows the details for confirmation. For “change tomorrow morning's reminder,” it opens the matching editor once a unique reminder is resolved. If a reminder recurs, editing the record changes the recurring schedule. The current data model does not support editing one occurrence independently. Ask to read activity progress to get recorded completions for a date in the patient's timezone.
- **Caregiver photographs.** Open a specific album photograph through the agent, then ask to remove that photo. The assistant rechecks the selected or recently opened photo against the assigned patient and requires confirmation. A family member photo and the member record are separate from deleting an album entry.
- **Navigation.** Ask to go back or return to the dashboard. An agent navigation request that would leave an edited form asks before discarding it. In conversational mode the assistant can resume after navigating and reading the result. It yields to activity and story narration to avoid recording the application’s own audio.

## Verification and limits

Run `npm run build`, `npm run server:build`, `npm run test:profile`, `npm run test:voice`, and `AGENT_TEST_DATABASE=true npm run test:agent` with a migrated, seeded disposable database. The integration test uses PostgreSQL and a fixture Gemini transport. It checks role and assignment restrictions, contextual family navigation, a voice reminder draft through confirmation and persistence, a matching readout, activity suggestions, and emergency contact updates.

Chromium with synthetic audio and provider fixtures verified profile photo navigation, unsaved input protection, spoken reminder confirmation and persistence, family navigation, and the Today view. Separate layout checks exercised three routes at mobile, tablet and desktop widths.

The agent uses the active locale and the existing Sarvam input and output. Some dynamic editor messages and forms still use English. Live natural-speech accuracy, accents, code mixing and synthesis across all seven languages are unverified. The unsaved screen prompt and device media permission still require a touch or keyboard action. Continuous listening is paused when a game or story owns playback. Medical care and emergency calling remain outside the assistant’s execution authority.
