import { interfaceText } from '../server/ui-messages'
import { languages } from './demo'

export type AppLanguage = typeof languages[number]
let currentLanguage: AppLanguage | undefined
const storageKey = 'smaran-saathi.patient-language'
export const languageTags: Record<AppLanguage, string> = {
  English: 'en-IN', Tamil: 'ta-IN', Hindi: 'hi-IN', Kannada: 'kn-IN',
  Telugu: 'te-IN', Malayalam: 'ml-IN', Bengali: 'bn-IN',
}

export function savedLanguage() {
  try {
    const value = localStorage.getItem(storageKey)
    return languages.find(language => value === language) ?? currentLanguage
  } catch { return currentLanguage }
}

export function saveLanguage(language: AppLanguage) {
  currentLanguage = language
  try { localStorage.setItem(storageKey, language) } catch { /* Keep this visit usable. */ }
  window.dispatchEvent(new CustomEvent<AppLanguage>('smaran-language', { detail: language }))
}

export const languageChoices: { language: AppLanguage; native: string; tag: string }[] = [
  { language: 'Tamil', native: 'தமிழ்', tag: 'ta' },
  { language: 'English', native: 'English', tag: 'en' },
  { language: 'Hindi', native: 'हिन्दी', tag: 'hi' },
  { language: 'Telugu', native: 'తెలుగు', tag: 'te' },
  { language: 'Kannada', native: 'ಕನ್ನಡ', tag: 'kn' },
  { language: 'Bengali', native: 'বাংলা', tag: 'bn' },
  { language: 'Malayalam', native: 'മലയാളം', tag: 'ml' },
]

const copy: Record<AppLanguage, readonly [string, string, string, string]> = {
  English: ['Welcome to SmaranSaathi. Say a language name, open Patient Mode, or open the caregiver demo. Never say your password.', 'You are signed in as the caregiver.', 'I could not complete sign-in. Try again, or use the sign-in form.', 'You have signed out.'],
  Tamil: ['ஸ்மரணசாதிக்கு வரவேற்கிறோம். ஒரு மொழியின் பெயரைச் சொல்லுங்கள் அல்லது நோயாளர் பகுதி, பராமரிப்பாளர் மாதிரியைத் திறக்கச் சொல்லுங்கள். கடவுச்சொல்லைச் சொல்ல வேண்டாம்.', 'பராமரிப்பாளராக உள்நுழைந்துவிட்டீர்கள்.', 'உள்நுழைய முடியவில்லை. மீண்டும் முயலுங்கள் அல்லது உள்நுழைவுப் படிவத்தைப் பயன்படுத்துங்கள்.', 'வெளியேறிவிட்டீர்கள்.'],
  Hindi: ['स्मरणसाथी में स्वागत है। किसी भाषा का नाम बोलें, मरीज़ का भाग खोलें, या देखभालकर्ता का डेमो खोलें। अपना पासवर्ड न बोलें।', 'आप देखभालकर्ता के रूप में साइन इन हो गए हैं।', 'साइन इन नहीं हो पाया। फिर कोशिश करें या फ़ॉर्म का इस्तेमाल करें।', 'आप साइन आउट हो गए हैं।'],
  Kannada: ['ಸ್ಮರಣಸಾಥಿಗೆ ಸ್ವಾಗತ. ಭಾಷೆಯ ಹೆಸರನ್ನು ಹೇಳಿ ಅಥವಾ ರೋಗಿಯ ವಿಭಾಗ ಅಥವಾ ಆರೈಕೆದಾರರ ಡೆಮೊ ತೆರೆಯಿರಿ. ಪಾಸ್‌ವರ್ಡ್ ಹೇಳಬೇಡಿ.', 'ನೀವು ಆರೈಕೆದಾರರಾಗಿ ಪ್ರವೇಶಿಸಿದ್ದೀರಿ.', 'ಪ್ರವೇಶಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಅರ್ಜಿಯನ್ನು ಬಳಸಿ.', 'ನೀವು ನಿರ್ಗಮಿಸಿದ್ದೀರಿ.'],
  Telugu: ['స్మరణసాథికి స్వాగతం. భాష పేరు చెప్పండి లేదా రోగి విభాగం, సంరక్షకుడి డెమో తెరవమని చెప్పండి. మీ పాస్‌వర్డ్ చెప్పవద్దు.', 'మీరు సంరక్షకుడిగా ప్రవేశించారు.', 'ప్రవేశించలేకపోయాము. మళ్లీ ప్రయత్నించండి లేదా ఫారమ్ ఉపయోగించండి.', 'మీరు నిష్క్రమించారు.'],
  Malayalam: ['സ്മരണസാഥിയിലേക്ക് സ്വാഗതം. ഭാഷയുടെ പേര് പറയുകയോ രോഗിയുടെ ഭാഗമോ പരിചാരകന്റെ ഡെമോയോ തുറക്കാൻ പറയുകയോ ചെയ്യൂ. പാസ്‌വേഡ് പറയരുത്.', 'നിങ്ങൾ പരിചാരകനായി പ്രവേശിച്ചു.', 'പ്രവേശിക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുകയോ ഫോം ഉപയോഗിക്കുകയോ ചെയ്യൂ.', 'നിങ്ങൾ പുറത്തുകടന്നു.'],
  Bengali: ['স্মরণসাথীতে স্বাগতম। একটি ভাষার নাম বলুন, রোগীর বিভাগ খুলুন অথবা পরিচর্যাকারীর ডেমো খুলুন। পাসওয়ার্ড বলবেন না।', 'আপনি পরিচর্যাকারী হিসেবে সাইন ইন করেছেন।', 'সাইন ইন করা যায়নি। আবার চেষ্টা করুন বা ফর্ম ব্যবহার করুন।', 'আপনি সাইন আউট করেছেন।'],
}

const passkeySaved: Record<AppLanguage, string> = {
  English: 'Your device is ready for passkey sign-in.', Tamil: 'இந்தச் சாதனத்தில் கடவுச்சொல் இல்லாமல் உள்நுழையலாம்.',
  Hindi: 'आपका डिवाइस पासकी से साइन इन करने के लिए तैयार है।', Kannada: 'ನಿಮ್ಮ ಸಾಧನವು ಪಾಸ್‌ಕೀ ಮೂಲಕ ಪ್ರವೇಶಿಸಲು ಸಿದ್ಧವಾಗಿದೆ.',
  Telugu: 'మీ పరికరం పాస్‌కీతో ప్రవేశించడానికి సిద్ధంగా ఉంది.', Malayalam: 'പാസ്‌കീ ഉപയോഗിച്ച് പ്രവേശിക്കാൻ നിങ്ങളുടെ ഉപകരണം തയ്യാറാണ്.',
  Bengali: 'পাসকি দিয়ে সাইন ইন করার জন্য আপনার ডিভাইস প্রস্তুত।',
}

const moduleGuide: Record<AppLanguage, string> = {
  English: 'On this page, use the microphone to ask for help, or say go back.',
  Tamil: 'இந்தப் பக்கத்தில் உதவி கேட்க ஒலிவாங்கியைப் பயன்படுத்துங்கள் அல்லது பின்னால் செல்லச் சொல்லுங்கள்.',
  Hindi: 'इस पेज पर मदद के लिए माइक्रोफ़ोन दबाएँ या वापस जाने के लिए कहें।',
  Kannada: 'ಈ ಪುಟದಲ್ಲಿ ಸಹಾಯಕ್ಕಾಗಿ ಮೈಕ್ರೊಫೋನ್ ಒತ್ತಿ ಅಥವಾ ಹಿಂದಕ್ಕೆ ಹೋಗಲು ಹೇಳಿ.',
  Telugu: 'ఈ పేజీలో సహాయం కోసం మైక్రోఫోన్ నొక్కండి లేదా వెనక్కి వెళ్లమని చెప్పండి.',
  Malayalam: 'ഈ പേജിൽ സഹായത്തിനായി മൈക്രോഫോൺ അമർത്തുക അല്ലെങ്കിൽ തിരികെ പോകാൻ പറയുക.',
  Bengali: 'এই পাতায় সাহায্য চাইতে মাইক্রোফোন চাপুন, অথবা ফিরে যেতে বলুন।',
}

export function speakGuidance(language: AppLanguage, message: 'welcome' | 'signedIn' | 'error' | 'signedOut' | 'passkeySaved' | 'module' | 'languageChanged') {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return
  const utterance = new SpeechSynthesisUtterance(message === 'languageChanged' ? interfaceText(language, 'Language changed.') : message === 'module' ? moduleGuide[language] : message === 'passkeySaved' ? passkeySaved[language] : copy[language][['welcome', 'signedIn', 'error', 'signedOut'].indexOf(message)])
  utterance.lang = languageTags[language]
  const locale = utterance.lang.split('-')[0]
  const voice = speechSynthesis.getVoices().find(item => item.localService && item.lang.toLowerCase().split(/[-_]/)[0] === locale)
  if (!voice) return
  utterance.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(utterance)
}
