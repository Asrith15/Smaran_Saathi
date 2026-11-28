# SmaranSaathi

Frontend foundation for a voice-first companion for older adults. Built with React, TypeScript, Vite, Tailwind CSS, and React Router.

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

All screens work locally without API keys. Demo access opens the workspace without signing in. Admin management and caregiver profile edits update in-memory sample data shared across workspace pages. The caregiver profile includes a fictional Tamil-speaking sample patient. Voice and accessibility choices are recorded as demo preferences. Family details and photos are also held in browser memory for the demo session. Routines and reminders are also session-only. Today uses the patient’s profile timezone. Reminder previews open manually and send no alerts. Activity history records only the activity and play date, with each start counted once. The story library, preferences, and play history are held in memory. Story controls simulate playback without audio. Voice Companion uses predefined replies and simulated interaction states without microphone access or sound. Reloading restores the original sample data. Real authentication, patient data, voice services, scheduled notifications, persistent photo storage, and backend work are future steps.

Shared design tokens and styles live in `src/styles.css`, reusable UI in `src/ui.tsx`, and routes in `src/main.tsx`.
