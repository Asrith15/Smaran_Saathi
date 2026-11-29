import { voiceLabel } from './voice-labels'
import { savedLanguage, saveLanguage } from './spoken-guidance'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { languages } from './demo'
import { ButtonLink, Card } from './ui'

type Language = typeof languages[number]
export const languageChoices: { language: Language; native: string; tag: string }[] = [
  { language: 'Tamil', native: 'தமிழ்', tag: 'ta' },
  { language: 'English', native: 'English', tag: 'en' },
  { language: 'Hindi', native: 'हिन्दी', tag: 'hi' },
  { language: 'Telugu', native: 'తెలుగు', tag: 'te' },
  { language: 'Kannada', native: 'ಕನ್ನಡ', tag: 'kn' },
  { language: 'Bengali', native: 'বাংলা', tag: 'bn' },
  { language: 'Malayalam', native: 'മലയാളം', tag: 'ml' },
]

const tamil: Record<string, string> = {
  'Change language': 'மொழியை மாற்றுங்கள்', 'Patient home': 'நோயாளர் முகப்பு',
  'Hello, friend.': 'வணக்கம், நண்பரே.', 'This is the SmaranSaathi demo.': 'இது ஸ்மரணசாதியின் மாதிரிப் பதிப்பு.',
  'Open Voice Companion': 'குரல் துணையைத் திறக்கவும்', 'See my schedule': 'என் அட்டவணை',
  'See my family': 'என் குடும்பம்', 'Try an activity': 'ஒரு செயல்பாட்டை முயற்சி செய்யுங்கள்',
  'Choose a story': 'ஒரு கதையைத் தேர்ந்தெடுங்கள்', 'Back to home': 'முகப்புக்குத் திரும்புங்கள்',
  'Voice Companion': 'குரல் துணை', 'Voice demo': 'குரல் மாதிரி', 'Ready': 'தயார்',
  'Listening': 'கேட்கிறது', 'Thinking': 'யோசிக்கிறது', 'Speaking': 'பேசுகிறது',
  'Tap to talk': 'பேசத் தொடுங்கள்', 'Stop listening': 'கேட்பதை நிறுத்துங்கள்',
  'Schedule voice': 'அட்டவணையைக் கேளுங்கள்', 'Hear today’s routine': 'இன்றைய அட்டவணையைக் கேளுங்கள்',
  'Hear what’s next': 'அடுத்து என்ன என்பதைக் கேளுங்கள்', 'Ask about my routine': 'அட்டவணையைப் பற்றிக் கேளுங்கள்',
  'Respond by voice': 'குரலில் பதிலளியுங்கள்', 'Reminder due': 'நினைவூட்டல் நேரம் வந்தது',
  'Close reminder': 'நினைவூட்டலை மூடுங்கள்', 'Loading reminders': 'நினைவூட்டல்கள் தயாராகின்றன',
  'Today’s reminders': 'இன்றைய நினைவூட்டல்கள்', 'Later': 'பிறகு',
  'Open a reminder here. This app does not send alerts.': 'நினைவூட்டலை இங்கே திறக்கலாம். இந்தச் செயலி எச்சரிக்கை அனுப்பாது.',
  'All set.': 'முடிந்தது.', 'You can reopen it under Later. This app will not send an alert.': 'பிறகு பட்டியலில் இதைத் திறக்கலாம். இந்தச் செயலி எச்சரிக்கை அனுப்பாது.',
  'Loading story': 'கதை தயாராகிறது', 'Live narration': 'கதையைக் கேளுங்கள்',
  'Repeat section': 'இந்தப் பகுதியை மீண்டும் கேளுங்கள்', 'Repeat story': 'கதையை மீண்டும் கேளுங்கள்',
  'Hear language notice': 'மொழி அறிவிப்பைக் கேளுங்கள்', 'Discussing': 'உரையாடுகிறது',
  'Cancel discussion': 'உரையாடலை நிறுத்துங்கள்', 'Paused': 'இடைநிறுத்தப்பட்டது',
  'Finished': 'முடிந்தது', 'Error': 'சிறிய தடை', 'Try again': 'மீண்டும் முயற்சி செய்யுங்கள்',
  'Choose a story to listen to or read.': 'கேட்க அல்லது படிக்க ஒரு கதையைத் தேர்ந்தெடுங்கள்.',
  'Repeat prompt': 'கேள்வியை மீண்டும் கேளுங்கள்', 'Next prompt': 'அடுத்த கேள்வி',
  'Stop and send': 'நிறுத்தி அனுப்புங்கள்', 'Allow microphone': 'ஒலிவாங்கிக்கு அனுமதி கொடுங்கள்',
  'Use activity choices': 'செயல்பாட்டின் தேர்வுகளைப் பயன்படுத்துங்கள்',
  'Repeat response': 'பதிலை மீண்டும் சொல்லுங்கள்', 'Speak slower': 'மெதுவாகப் பேசுங்கள்',
  'Stop speaking': 'பேச்சை நிறுத்துங்கள்', 'Exit to Patient Home': 'நோயாளர் முகப்புக்குத் திரும்புங்கள்',
  'Conversation': 'உரையாடல்', 'Example prompt': 'மாதிரிக் கேள்வி', 'Companion': 'துணை',
  'Language': 'மொழி', 'Activities': 'செயல்பாடுகள்', 'Stories': 'கதைகள்', 'My family': 'என் குடும்பம்',
  'Today': 'இன்று', 'My schedule': 'என் அட்டவணை', 'Current activity': 'இப்போதைய செயல்பாடு',
  'Next activity': 'அடுத்த செயல்பாடு', 'Reminder preview': 'நினைவூட்டல் மாதிரி',
  'Done': 'முடிந்தது', 'Remind me later': 'பிறகு நினைவூட்டுங்கள்', 'Repeat': 'மீண்டும்',
  'Play': 'தொடங்குங்கள்', 'Pause': 'இடைநிறுத்துங்கள்', 'Resume': 'தொடருங்கள்', 'Stop': 'நிறுத்துங்கள்',
  'Read story text': 'கதையைப் படியுங்கள்', 'Choose another story': 'வேறொரு கதையைத் தேர்ந்தெடுங்கள்',
  'Choose an activity': 'ஒரு செயல்பாட்டைத் தேர்ந்தெடுங்கள்', 'Start activity': 'செயல்பாட்டைத் தொடங்குங்கள்',
  'Stop activity': 'செயல்பாட்டை நிறுத்துங்கள்', 'Finish activity': 'செயல்பாட்டை முடிக்கவும்',
  'Play again': 'மீண்டும் விளையாடுங்கள்', 'Skip': 'தவிர்க்கவும்',
  'Hear the prompt': 'கேள்வியைக் கேளுங்கள்', 'Try a voice answer': 'குரல் பதிலை முயற்சி செய்யுங்கள்',
  'Use sample response': 'மாதிரிப் பதிலைப் பயன்படுத்துங்கள்',
  'Ask about this story': 'இந்தக் கதையைப் பற்றிக் கேளுங்கள்',
  'Family voice': 'குடும்பக் குரல்', 'Open voice details': 'குரல் விவரங்களைத் திறக்கவும்',
  'Close voice details': 'குரல் விவரங்களை மூடுங்கள்', 'Read voice response': 'குரல் பதிலைப் படியுங்கள்',
  'Hear family details': 'குடும்ப விவரங்களைக் கேளுங்கள்', 'Ask about this person': 'இவரைப் பற்றிக் கேளுங்கள்',
  'Hear photo details': 'பட விவரங்களைக் கேளுங்கள்', 'Ask about this photo': 'இந்தப் படத்தைப் பற்றிக் கேளுங்கள்',
  'Back to Patient Demo': 'நோயாளர் முகப்புக்குத் திரும்புங்கள்', 'Cancel': 'ரத்து செய்யுங்கள்',
  'Story player': 'கதை கேட்கும் பகுதி', 'Talk about the story': 'கதையைப் பற்றிப் பேசுங்கள்',
  'Narration preview': 'கதை சொல்லும் மாதிரி', 'Slow pace': 'மெதுவான வேகம்', 'Next section': 'அடுத்த பகுதி',
  'Choose a story you’d like to read or try in the demo player.': 'படிக்க அல்லது கேட்க ஒரு கதையைத் தேர்ந்தெடுங்கள்.',
  'Tap the button when you’re ready to try a demo turn.': 'தயாரானதும் பொத்தானைத் தொடுங்கள்.',
  'Tap again to use an example prompt.': 'மாதிரிக் கேள்வியைப் பயன்படுத்த மீண்டும் தொடுங்கள்.',
  'The companion is preparing a demo reply.': 'துணை ஒரு மாதிரிப் பதிலைத் தயாரிக்கிறது.',
  'The demo reply is shown in the conversation.': 'மாதிரிப் பதில் உரையாடலில் காட்டப்படுகிறது.',
  'Try a sample conversation without microphone or audio.': 'ஒலி இல்லாமல் ஒரு மாதிரி உரையாடலை முயற்சி செய்யுங்கள்.',
  'Repeating response': 'பதில் மீண்டும் காட்டப்படுகிறது',
  'Example prompts and replies': 'மாதிரிக் கேள்விகளும் பதில்களும்',
  'Your demo conversation will appear here.': 'உங்கள் மாதிரி உரையாடல் இங்கே தோன்றும்.',
  'Choose something you’d like to try.': 'முயற்சி செய்ய விரும்பும் ஒன்றைத் தேர்ந்தெடுங்கள்.',
  'Your family members and their photos.': 'உங்கள் குடும்பத்தினரும் அவர்களின் படங்களும்.',
  'All activities': 'அனைத்துச் செயல்பாடுகளும்',
  'Choose a reminder to try it. This demo sends no alerts.': 'ஒரு நினைவூட்டலைத் தேர்ந்தெடுங்கள். இந்த மாதிரி எச்சரிக்கைகளை அனுப்பாது.',
  'Photo albums': 'படத் தொகுப்புகள்',
  'Hear my schedule': 'என் அட்டவணையைக் கேளுங்கள்',
}

const PatientLanguage = createContext<Language>('English')

export function usePatientLanguage() {
  const language = useContext(PatientLanguage)
  return { language, t: (text: string) => language === 'Tamil' ? tamil[text] ?? voiceLabel(language, text) : voiceLabel(language, text) }
}

export function PatientLayout({ availability, onRetry, reducedMotion, agent }: {
  availability?: 'loading' | 'error'
  onRetry?: () => void
  reducedMotion?: boolean
  agent?: ReactNode
}) {
  const [language, setLanguage] = useState<Language | undefined>(savedLanguage)
  const [choosing, setChoosing] = useState(false)
  useEffect(() => {
    function update(event: Event) {
      const value = (event as CustomEvent<Language>).detail
      if (languages.includes(value)) { setLanguage(value); setChoosing(false) }
    }
    window.addEventListener('smaran-language', update)
    return () => window.removeEventListener('smaran-language', update)
  }, [])
  const { pathname } = useLocation()
  const home = pathname.replace(/\/+$/, '') === '/patient'
  const t = (text: string) => language === 'Tamil' ? tamil[text] ?? text : text

  function choose(value: Language) {
    saveLanguage(value)
    setLanguage(value)
    setChoosing(false)
  }

  if (!language || choosing) return <main className="container patient-language-picker">
    <Card>
      <h1>Choose your language</h1>
      <p lang="ta">உங்கள் மொழியைத் தேர்ந்தெடுங்கள்</p>
      <div className="patient-language-grid">{languageChoices.map(({ language: option, native, tag }) =>
        <button key={option} type="button" className="button button-secondary" onClick={() => choose(option)}>
          <strong lang={tag}>{native}</strong>{native !== option && <span>{option}</span>}
        </button>)}</div>
      {language ? <button type="button" className="button button-secondary" onClick={() => setChoosing(false)}>{t('Cancel')}</button>
        : <ButtonLink to="/" secondary>Back to home</ButtonLink>}
    </Card>
  </main>

  return <PatientLanguage.Provider value={language}>
    <div className="patient-layout" data-reduced-motion={reducedMotion || undefined}>
      <nav className="container patient-language-bar" aria-label="Patient navigation">
        {!home && <ButtonLink to="/patient" secondary>{t('Patient home')}</ButtonLink>}
        <button className="button button-secondary" type="button" onClick={() => setChoosing(true)}>
          {t('Change language')} · <span lang={languageChoices.find(choice => choice.language === language)?.tag}>{languageChoices.find(choice => choice.language === language)?.native}</span>
        </button>
      </nav>
      {language !== 'English' && <p className="container patient-language-note" lang="en">
        {language === 'Tamil' ? 'Some demo content is available in English.' : 'Demo controls and untranslated content are shown in English.'}
      </p>}
      {!availability && agent}
      {availability ? <main className="container patient-family">
        <Card className="patient-voice-stack">
          {availability === 'loading' ? <p role="status">Getting things ready…</p>
            : <><p role="alert">Things are taking a little longer. You can try again when you’re ready.</p>
              <button className="button" type="button" onClick={onRetry}>Try again</button></>}
          <ButtonLink to="/" secondary>{t('Back to home')}</ButtonLink>
        </Card>
      </main> : <Outlet />}
    </div>
  </PatientLanguage.Provider>
}
