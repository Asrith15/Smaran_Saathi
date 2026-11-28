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
| `/caregiver/profile`, `/caregiver/{family,routines,reminders,activities,stories,settings}` | Patient details and future feature sections |
| `/patient` | Patient demo with larger type and controls |

All screens work locally without API keys. Demo access opens the workspace without signing in. Admin management updates in-memory sample data shared across workspace pages. Reloading restores the original sample data. Real authentication, patient data, voice services, reminders, games, photo uploads, and backend work are future steps.

Shared design tokens and styles live in `src/styles.css`, reusable UI in `src/ui.tsx`, and routes in `src/main.tsx`.
