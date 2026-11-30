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
  Bengali: 'এই পাতায় সাহায্য চাইতে মাইक্রোফোন চাপুন, অথবা ফিরে যেতে বলুন।',
}

const voicePrompts: Record<AppLanguage, Record<string, string>> = {
  English: {
    'listening': 'I\'m listening. Please speak clearly.',
    'thinking': 'Let me think about that.',
    'speaking': 'I\'m speaking now. Please listen.',
    'microphone_test_start': 'Say a short phrase. I will not send this to the server.',
    'microphone_test_success': 'Your microphone is working well.',
    'microphone_test_failure': 'I did not hear any sound. Please check your microphone.',
    'ready': 'I\'m ready to listen.',
    'error': 'Something went wrong. Please try again.',
  },
  Tamil: {
    'listening': 'நான் கேட்கிறேன். தெளிவாகப் பேசுங்கள்.',
    'thinking': 'அதைப் பற்றி சிந்தனை செய்கிறேன்.',
    'speaking': 'இப்போது பேசுகிறேன். கேளுங்கள்.',
    'microphone_test_start': 'சுருக்கமான சொற்றொடர் சொல்லுங்கள். நான் இதை சேவகனுக்கு அனுப்ப மாட்டேன்.',
    'microphone_test_success': 'உங்கள் மைக்ரோஃபோன் நன்றாக வேலை செய்கிறது.',
    'microphone_test_failure': 'நான் ஒரு சொல்லையும் கேட்கவில்லை. உங்கள் மைக்ரோஃபோனை சரிபார்க்கவும்.',
    'ready': 'நான் கேட்க தயாரிருக்கிறேன்.',
    'error': 'ஏதோ தவறு நடந்தது. மீண்டும் முயலுங்கள்.',
  },
  Hindi: {
    'listening': 'मैं सुन रहा हूँ। कृपया स्पष्ट रूप से बोलें।',
    'thinking': 'मैं उस पर सोच रहा हूँ।',
    'speaking': 'अब मैं बोल रहा हूँ। कृपया सुनें।',
    'microphone_test_start': 'एक छोटा वाक्य बोलें। मैं इसे सर्वर को नहीं भेजूँगा।',
    'microphone_test_success': 'आपका माइक्रोफोन ठीक काम कर रहा है।',
    'microphone_test_failure': 'मुझे कोई आवाज़ नहीं सुनाई दी। कृपया अपने माइक्रोफोन की जाँच करें।',
    'ready': 'मैं सुनने के लिए तैयार हूँ।',
    'error': 'कुछ गलत हुआ। कृपया फिर से कोशिश करें।',
  },
  Telugu: {
    'listening': 'నేను వింటున్నాను. దయచేసి స్పష్టంగా మాట్లాడండి.',
    'thinking': 'ఆ గురించి ఆలోచిస్తున్నాను.',
    'speaking': 'ఇప్పుడు మాట్లాడుతున్నాను. దయచేసి వినండి.',
    'microphone_test_start': 'చిన్న పదబంధం చెప్పండి. నేను దీన్ని సర్వర్‌కు పంపను.',
    'microphone_test_success': 'మీ మైక్రోఫోన్ బాగా పనిచేస్తోంది.',
    'microphone_test_failure': 'నేను ఎటువంటి శబ్దం వినలేదు. దయచేసి మీ మైక్రోఫోన్‌ను తనిఖీ చేయండి.',
    'ready': 'నేను వినడానికి సిద్ధంగా ఉన్నాను.',
    'error': 'ఏదో తప్పు జరిగింది. దయచేసి మళ్లీ ప్రయత్నించండి.',
  },
  Kannada: {
    'listening': 'ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ. ದಯವಿಟ್ಟು ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
    'thinking': 'ನಾನು ಅದರ ಬಗ್ಗೆ ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ.',
    'speaking': 'ಈಗ ನಾನು ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ದಯವಿಟ್ಟು ಆಲಿಸಿ.',
    'microphone_test_start': 'ಮೊಟ್ಟಮೊದಲ ನುಡಿಸಮೂಹವನ್ನು ಹೇಳಿ. ನಾನು ಇದನ್ನು ಸರ್ವರ್‌ಗೆ ಕಳುಹಿಸುವುದಿಲ್ಲ.',
    'microphone_test_success': 'ನಿಮ್ಮ ಮೈಕ್ರೋಫೋನ್ ಚೆನ್ನಾಗಿ ಕೆಲಸ ಮಾಡುತ್ತಿದೆ.',
    'microphone_test_failure': 'ನಾನು ಯಾವುದೇ ಧ್ವನಿಯನ್ನು ಕೇಳಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೈಕ್ರೋಫೋನ್ ಅನ್ನು ಪರಿಶೀಲಿಸಿ.',
    'ready': 'ನಾನು ಕೇಳಲು ಸಿದ್ಧವಾಗಿದ್ದೇನೆ.',
    'error': 'ಯಾವುದೋ ತಪ್ಪು ಸಂಭವಿಸಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
  },
  Malayalam: {
    'listening': 'ഞാൻ കേൾക്കുകയാണ്. ദയവായി വ്യക്തമായി പങ്കുവെയ്ക്കുക.',
    'thinking': 'ഞാൻ അതിനെ കുറിച്ച് ചിന്തിക്കുകയാണ്.',
    'speaking': 'ഞാൻ ഇപ്പോൾ സംസാരിക്കുകയാണ്. ദയവായി കേൾക്കുക.',
    'microphone_test_start': 'ഒരു ചെറിയ വാക്യം പറയുക. ഞാൻ ഇത് സെർവറിലേക്ക് അയയ്ക്കില്ല.',
    'microphone_test_success': 'നിങ്ങളുടെ മൈക്രോഫോൺ നന്നായി പ്രവർത്തിക്കുകയാണ്.',
    'microphone_test_failure': 'ഞാൻ ഒരു ശബ്ദവും കേട്ടില്ല. ദയവായി നിങ്ങളുടെ മൈക്രോഫോൺ പരിശോധിക്കുക.',
    'ready': 'ഞാൻ കേൾക്കാൻ തയ്യാറാണ്.',
    'error': 'എന്തോ കുഴപ്പം സംഭവിച്ചു. ദയവായി വീണ്ടും ശ്രമിക്കുക.',
  },
  Bengali: {
    'listening': 'আমি শুনছি। দয়া করে স্পষ্টভাবে কথা বলুন।',
    'thinking': 'আমি এটি সম্পর্কে চিন্তা করছি।',
    'speaking': 'আমি এখন কথা বলছি। দয়া করে শুনুন।',
    'microphone_test_start': 'একটি সংক্ষিপ্ত বাক্য বলুন। আমি এটি সার্ভারে পাঠাব না।',
    'microphone_test_success': 'আপনার মাইক্রোফোন ভালভাবে কাজ করছে।',
    'microphone_test_failure': 'আমি কোন শব্দ শুনিনি। দয়া করে আপনার মাইক্রোফোন পরীক্ষা করুন।',
    'ready': 'আমি শোনার জন্য প্রস্তুত।',
    'error': 'কিছু ভুল হয়েছে। দয়া করে আবার চেষ্টা করুন।',
  },
}

export function speakPrompt(language: AppLanguage, promptKey: keyof typeof voicePrompts.English) {
  const prompt = voicePrompts[language]?.[promptKey]
  if (!prompt || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return
  const utterance = new SpeechSynthesisUtterance(prompt)
  utterance.lang = languageTags[language]
  const locale = utterance.lang.split('-')[0]
  const voice = speechSynthesis.getVoices().find(item => item.localService && item.lang.toLowerCase().split(/[-_]/)[0] === locale)
  if (!voice) return
  utterance.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(utterance)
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
