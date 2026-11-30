export const schedulePhrases = {
  English: { done: ['done', "i'm done", 'i am done', 'mark as done'], later: ['remind me later', 'later'], repeat: ['repeat', 'say it again'], next: ['what’s next', "what's next", 'what is next', 'whats next', 'next activity', 'next'], today: ["today's routine", 'today’s routine', 'today', 'today s routine', 'my schedule', 'what is on my schedule', 'what is my routine today', 'what is my schedule today', 'tell me today’s routine', 'tell me my routine'] },
  Tamil: { done: ['முடிந்தது', 'முடித்துவிட்டேன்'], later: ['பிறகு நினைவூட்டுங்கள்', 'பிறகு'], repeat: ['மீண்டும்', 'மீண்டும் சொல்லுங்கள்'], next: ['அடுத்து என்ன', 'அடுத்த செயல்பாடு'], today: ['இன்றைய அட்டவணை', 'இன்றைய தினசரி திட்டம்', 'என் அட்டவணை'] },
  Hindi: { done: ['हो गया', 'पूरा हो गया'], later: ['बाद में याद दिलाओ', 'बाद में याद दिलाएँ', 'बाद में'], repeat: ['दोहराओ', 'फिर से'], next: ['आगे क्या है', 'अगली गतिविधि'], today: ['आज की दिनचर्या', 'आज का कार्यक्रम'] },
  Telugu: { done: ['అయిపోయింది', 'పూర్తయింది'], later: ['తర్వాత గుర్తు చేయండి', 'తర్వాత'], repeat: ['మళ్లీ చెప్పండి', 'మళ్లీ'], next: ['తర్వాత ఏమిటి', 'తదుపరి పని'], today: ['ఈరోజు దినచర్య', 'ఈరోజు పనులు'] },
  Kannada: { done: ['ಮುಗಿದಿದೆ', 'ಮುಗಿಸಿದೆ'], later: ['ನಂತರ ನೆನಪಿಸಿ', 'ನಂತರ'], repeat: ['ಮತ್ತೆ ಹೇಳಿ', 'ಮತ್ತೆ'], next: ['ಮುಂದೇನು', 'ಮುಂದಿನ ಚಟುವಟಿಕೆ'], today: ['ಇಂದಿನ ದಿನಚರಿ', 'ಇಂದಿನ ವೇಳಾಪಟ್ಟಿ'] },
  Bengali: { done: ['হয়ে গেছে', 'শেষ করেছি'], later: ['পরে মনে করিয়ে দিন', 'পরে'], repeat: ['আবার বলুন', 'আবার'], next: ['এরপর কী', 'পরের কাজ'], today: ['আজকের রুটিন', 'আজকের সময়সূচি'] },
  Malayalam: { done: ['പൂർത്തിയായി', 'കഴിഞ്ഞു'], later: ['പിന്നീട് ഓർമ്മിപ്പിക്കൂ', 'പിന്നീട്'], repeat: ['വീണ്ടും പറയൂ', 'വീണ്ടും'], next: ['അടുത്തത് എന്താണ്', 'അടുത്ത പ്രവർത്തനം'], today: ['ഇന്നത്തെ ദിനചര്യ', 'ഇന്നത്തെ പരിപാടി'] },
}

function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}'\s]/gu, ' ').trim().replace(/\s+/g, ' ')
}

export function scheduleIntent(text: string, language: keyof typeof schedulePhrases, mode: 'routine' | 'reminder') {
  const candidates = mode === 'routine' ? ['next', 'today'] as const : ['done', 'later', 'repeat'] as const
  const value = normalize(text)
  return candidates.find(intent => schedulePhrases[language][intent].some(phrase => normalize(phrase) === value))
}
