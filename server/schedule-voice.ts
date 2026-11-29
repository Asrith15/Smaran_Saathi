import { demoScheduleText } from './patient-module-copy.ts'
import { Router } from 'express'
import { ApiError, choice, object, text, uuid } from './api-validation.ts'
import { database } from './database.ts'
import type { VoiceLanguage } from './sarvam-voice.ts'
import { scheduleClock } from './schedule-clock.ts'

type Now = ReturnType<typeof scheduleClock>
type ReminderState = 'done' | 'later'
type Intent = ReminderState | 'repeat'
type Reminder = {
  id: string; title: string; description: string; time: string; due: boolean; voice: boolean
  state: ReminderState | 'open'; responseOptions: Intent[]
}
type RoutineOccurrence = { id: string; title: string; description: string; time: string; state: 'done' | 'open' }

// Fixed SQL for daily, selected ISO weekday, and one-time occurrences.
const insideDay = `r.enabled AND (r.recurrence = 'daily' OR
  (r.recurrence = 'weekly' AND $3::smallint = ANY(r.weekdays)) OR
  (r.recurrence = 'once' AND r.scheduled_date = $2::date))`

export function patientClock(patient: { profile?: { timezone?: string } }, now?: Date) {
  return scheduleClock(patient.profile?.timezone || 'Asia/Kolkata', now)
}

export async function remindersForToday(patientId: string, clock: Now, id?: string) {
  const { rows } = await database.query<Reminder>(`
    SELECT r.id, r.title, coalesce(r.description, '') AS description,
      to_char(r.scheduled_time, 'HH24:MI') AS time, r.scheduled_time <= $4::time AS due,
      r.voice_enabled AS voice, coalesce(o.state, 'open') AS state, r.response_options AS "responseOptions"
    FROM reminders r LEFT JOIN reminder_occurrences o ON o.reminder_id=r.id AND o.local_date=$2
    WHERE r.patient_id=$1 AND r.visual_enabled AND ${insideDay}
      AND ($5::uuid IS NULL OR r.id=$5)
    ORDER BY r.scheduled_time, r.id
  `, [patientId, clock.date, clock.weekday, clock.time, id ?? null])
  return rows
}

export async function routinesForToday(patientId: string, clock: Now) {
  const { rows } = await database.query<RoutineOccurrence>(`
    SELECT r.id, r.title, coalesce(r.description, '') AS description,
      to_char(r.scheduled_time, 'HH24:MI') AS time, coalesce(o.state, 'open') AS state
    FROM routines r LEFT JOIN routine_occurrences o ON o.routine_id=r.id AND o.local_date=$2
    WHERE r.patient_id=$1 AND r.enabled AND ${insideDay}
    ORDER BY r.scheduled_time,r.display_order,r.id
  `, [patientId, clock.date, clock.weekday])
  return rows
}

export async function saveRoutineState(patientId: string, clock: Now, id: string) {
  const { rows: [updated] } = await database.query<{ state: 'done' }>(`
    INSERT INTO routine_occurrences (routine_id, local_date, state)
    SELECT r.id, $2::date, 'done' FROM routines r
    WHERE r.patient_id=$1 AND r.id=$4 AND ${insideDay} AND r.enabled
      AND r.scheduled_time <= $5::time
    ON CONFLICT (routine_id, local_date) DO UPDATE SET
      state='done', updated_at=CASE WHEN routine_occurrences.state='done' THEN routine_occurrences.updated_at ELSE now() END
    RETURNING state
  `, [patientId, clock.date, clock.weekday, id, clock.time])
  if (!updated) throw new ApiError(404, 'This routine is not available to mark as done.')
  return updated.state
}

export async function activeReminder(patientId: string, clock: Now, input: Record<string, unknown>) {
  const id = uuid(input.reminderId, 'reminder ID')
  if (input.date !== clock.date) throw new ApiError(409, 'The local day has changed. Refresh today’s reminders.')
  const [item] = await remindersForToday(patientId, clock, id)
  if (!item) throw new ApiError(404, 'This reminder is no longer available.')
  return item
}

export async function saveReminderState(patientId: string, clock: Now, id: string, state: ReminderState) {
  const { rows: [updated] } = await database.query<{ state: ReminderState }>(`
    INSERT INTO reminder_occurrences (reminder_id, local_date, state)
    SELECT r.id, $2::date, $5 FROM reminders r
    WHERE r.patient_id=$1 AND r.id=$4 AND r.visual_enabled AND ${insideDay}
      AND $5 = ANY(r.response_options)
    FOR UPDATE OF r
    ON CONFLICT (reminder_id, local_date) DO UPDATE SET
      state=CASE WHEN reminder_occurrences.state='done' THEN 'done' ELSE EXCLUDED.state END,
      updated_at=CASE WHEN reminder_occurrences.state IN ('done', EXCLUDED.state) THEN reminder_occurrences.updated_at ELSE now() END
    RETURNING state
  `, [patientId, clock.date, clock.weekday, id, state])
  if (!updated) throw new ApiError(404, 'This reminder response is no longer available.')
  return updated.state
}

export const scheduleApi = Router()
scheduleApi.get('/routines', async (_req, res) => {
  const clock = patientClock(res.locals.patient)
  res.json({ data: { date: clock.date, items: await routinesForToday(res.locals.patientId, clock) } })
})

scheduleApi.post('/routine-state', async (req, res) => {
  const body = object(req.body)
  const id = uuid(body.routineId, 'routine ID')
  const clock = patientClock(res.locals.patient)
  if (text(body, 'date', 10, true) !== clock.date) throw new ApiError(409, 'The local day has changed. Refresh today’s routines.')
  res.json({ data: { state: await saveRoutineState(res.locals.patientId, clock, id) } })
})

scheduleApi.get('/reminders', async (_req, res) => {
  const clock = patientClock(res.locals.patient)
  res.json({ data: { date: clock.date, items: await remindersForToday(res.locals.patientId, clock) } })
})

scheduleApi.post('/reminder-state', async (req, res) => {
  const body = object(req.body)
  const state = choice(body, 'state', ['done', 'later']) as ReminderState
  const clock = patientClock(res.locals.patient)
  const reminder = await activeReminder(res.locals.patientId, clock, body)
  res.json({ data: { state: await saveReminderState(res.locals.patientId, clock, reminder.id, state) } })
})

const copy = {
  English: ['Today’s routine', 'Next activity', 'There is nothing else scheduled today.', 'There are more activities in your schedule.', 'Here is your reminder', 'All set.', 'You can reopen it under Later. This app will not send an alert.', 'I wasn’t sure. You can use the buttons below.'],
  Tamil: ['இன்றைய அட்டவணை', 'அடுத்த செயல்பாடு', 'இன்று வேறு செயல்பாடுகள் இல்லை.', 'அட்டவணையில் மேலும் செயல்பாடுகள் உள்ளன.', 'உங்களுக்கான நினைவூட்டல்', 'முடிந்தது.', 'பிறகு பட்டியலில் இதைத் திறக்கலாம். இந்தச் செயலி எச்சரிக்கை அனுப்பாது.', 'எனக்குத் தெளிவாகப் புரியவில்லை. கீழே உள்ள பொத்தான்களைப் பயன்படுத்தலாம்.'],
  Hindi: ['आज की दिनचर्या', 'अगली गतिविधि', 'आज के लिए और कुछ तय नहीं है।', 'आपकी सूची में और गतिविधियाँ हैं।', 'यह आपका रिमाइंडर है', 'हो गया।', 'इसे बाद की सूची में खोल सकते हैं। ऐप कोई अलर्ट नहीं भेजेगा।', 'मुझे ठीक से समझ नहीं आया। आप नीचे के बटन इस्तेमाल कर सकते हैं।'],
  Telugu: ['ఈరోజు దినచర్య', 'తదుపరి పని', 'ఈరోజు ఇక ఏ పనులూ లేవు.', 'మీ జాబితాలో మరికొన్ని పనులు ఉన్నాయి.', 'ఇదిగో మీ గుర్తుచూపు', 'అయిపోయింది.', 'తర్వాత జాబితాలో దీన్ని మళ్లీ తెరవవచ్చు. ఈ యాప్ అలర్ట్ పంపదు.', 'నాకు స్పష్టంగా అర్థం కాలేదు. కింద ఉన్న బటన్లను ఉపయోగించవచ్చు.'],
  Kannada: ['ಇಂದಿನ ದಿನಚರಿ', 'ಮುಂದಿನ ಚಟುವಟಿಕೆ', 'ಇಂದು ಇನ್ನೇನೂ ನಿಗದಿಯಾಗಿಲ್ಲ.', 'ನಿಮ್ಮ ಪಟ್ಟಿಯಲ್ಲಿ ಇನ್ನಷ್ಟು ಚಟುವಟಿಕೆಗಳಿವೆ.', 'ಇದು ನಿಮ್ಮ ನೆನಪೋಲೆ', 'ಮುಗಿದಿದೆ.', 'ನಂತರದ ಪಟ್ಟಿಯಲ್ಲಿ ಇದನ್ನು ತೆರೆಯಬಹುದು. ಈ ಆ್ಯಪ್ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸುವುದಿಲ್ಲ.', 'ನನಗೆ ಸ್ಪಷ್ಟವಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಕೆಳಗಿನ ಬಟನ್‌ಗಳನ್ನು ಬಳಸಬಹುದು.'],
  Bengali: ['আজকের রুটিন', 'পরের কাজ', 'আজ আর কিছু নির্ধারিত নেই।', 'আপনার সময়সূচিতে আরও কাজ আছে।', 'এটি আপনার স্মারক', 'হয়ে গেছে।', 'পরে তালিকা থেকে আবার খুলতে পারেন। অ্যাপ কোনো বিজ্ঞপ্তি পাঠাবে না।', 'ঠিক বুঝতে পারিনি। নিচের বোতামগুলো ব্যবহার করতে পারেন।'],
  Malayalam: ['ഇന്നത്തെ ദിനചര്യ', 'അടുത്ത പ്രവർത്തനം', 'ഇന്ന് മറ്റൊന്നും നിശ്ചയിച്ചിട്ടില്ല.', 'നിങ്ങളുടെ പട്ടികയിൽ കൂടുതൽ പ്രവർത്തനങ്ങളുണ്ട്.', 'ഇതാ നിങ്ങളുടെ ഓർമ്മപ്പെടുത്തൽ', 'പൂർത്തിയായി.', 'പിന്നീടുള്ള പട്ടികയിൽ ഇത് വീണ്ടും തുറക്കാം. ആപ്പ് അറിയിപ്പ് അയയ്ക്കില്ല.', 'എനിക്ക് വ്യക്തമായി മനസ്സിലായില്ല. താഴെയുള്ള ബട്ടണുകൾ ഉപയോഗിക്കാം.'],
} as const

export const scheduleVoiceText = (language: VoiceLanguage, outcome: 'done' | 'later' | 'unclear') =>
  copy[language][{ done: 5, later: 6, unclear: 7 }[outcome]]

export function reminderText(reminder: Reminder, language: VoiceLanguage) {
  return `${copy[language][4]}: ${demoScheduleText(reminder.id, language, reminder.title)}.${reminder.description ? ` ${demoScheduleText(reminder.id, language, reminder.description)}` : ''}`
}

export async function routineText(patientId: string, clock: Now, language: VoiceLanguage, intent: 'today' | 'next') {
  const { rows } = await database.query<{ id: string; title: string; time: string }>(`
    SELECT r.id, r.title, to_char(r.scheduled_time, 'HH24:MI') AS time
    FROM routines r WHERE r.patient_id=$1 AND ${insideDay}
      AND (NOT $4::boolean OR r.scheduled_time > $5::time)
    ORDER BY r.scheduled_time,r.display_order,r.id LIMIT $6
  `, [patientId, clock.date, clock.weekday, intent === 'next', clock.time, intent === 'next' ? 1 : 11])
  if (!rows.length) return copy[language][2]
  const label = copy[language][intent === 'next' ? 1 : 0]
  const items = rows.slice(0, 10).map(item => `${item.time}, ${demoScheduleText(item.id, language, item.title)}`).join('. ')
  return `${label}: ${items}.${rows.length > 10 ? ` ${copy[language][3]}` : ''}`
}
