# Multilingual UI and voice

Apply the current database migrations before starting the API. The language chooser updates the interface immediately and saves the preference in the browser. A signed-in account also saves its interface preference in PostgreSQL, which restores the selection on a browser without a local preference. The configured patient profile language is a separate caregiver-managed value and is preserved. Saved names, photos, schedules and story excerpts retain their original content.

The shared interface catalog covers common landing, sign-in, dashboard, navigation, family, profile, story and schedule strings in English, Tamil, Telugu, Malayalam, Kannada, Hindi and Bengali. The web build bundles regional Noto Sans script fonts. The active locale changes the document language, and the voice schedule view formats selected clock times with the regional locale.

## Voice and context

- With the existing fictional-data agent and Sarvam settings, use the microphone to choose a language at local demo entry or change it from the workspace. Sarvam synthesizes a workspace language confirmation in the selected language. Static onboarding guidance uses installed device voices as a fallback.
- The workspace sends Saaras the active locale and requests code-mixed transcription. The Gemini planner receives the active response language and uses allow-listed tools. Unclear speech offers a translated clarification. Repeat and slower speech use the most recent response in the same language.
- Patient family requests use authorized current PostgreSQL records. “I miss my daughter” offers photographs if one matching relative can be resolved. “Show her photos” rechecks the recent relative and opens the matching gallery view. Two matching relatives trigger clarification. The model receives a flag that the previous relative exists, without receiving their database identifier.
- The staff language setting never confirms a pending record edit. Conversation context and recorded speech are not stored in PostgreSQL. Recent references and replay text are short-lived session state.

## Verification

Run `npm run build`, `npm run server:build`, `npm run test:profile`, `npm run test:voice`, and `AGENT_TEST_DATABASE=true npm run test:agent` with a migrated, seeded disposable database. The agent integration test uses PostgreSQL and a fixture Gemini transport. It verifies that a family follow-up opens the correct saved record, and that a signed-in user can save and read back a different interface language.

Chromium smoke checks exercised all seven locales at mobile, tablet and desktop widths for the landing and Patient Home screens. They also checked a localized caregiver login, language switching across workspace navigation, and restoration from the authenticated account.

Run `npm run audit:i18n` for a candidate list of English JSX strings outside the shared catalog. The scan is heuristic and can include Tamil-only keys and source expressions. The test suite checks that all seven catalog rows contain every shared key. Some deeper forms, generated status text, and accessibility descriptions remain in English. There is no full localization guarantee. Live microphone quality, regional and code-mixed transcription accuracy, natural synthesis, and native-speaker review across all seven languages still need evaluation with provider keys and target devices. Audio uses bounded turns with the existing opt-in resume behavior.
