import { ApiError, choice, uuid } from './api-validation.ts'
import { database } from './database.ts'
import type { VoiceLanguage } from './sarvam-voice.ts'

const labels = {
  English: ['Name', 'Relationship', 'Preferred name', 'Description', 'Caregiver notes', 'Caption', 'Photo details', 'I don’t have that information here.'],
  Tamil: ['பெயர்', 'உறவு', 'விரும்பும் பெயர்', 'விளக்கம்', 'பராமரிப்பாளர் குறிப்பு', 'படக் குறிப்பு', 'பட விவரங்கள்', 'அந்தத் தகவல் என்னிடம் இல்லை.'],
  Hindi: ['नाम', 'रिश्ता', 'पसंदीदा नाम', 'विवरण', 'देखभालकर्ता के नोट्स', 'चित्र का शीर्षक', 'चित्र का विवरण', 'मेरे पास वह जानकारी नहीं है।'],
  Telugu: ['పేరు', 'సంబంధం', 'ఇష్టమైన పేరు', 'వివరణ', 'సంరక్షకుడి గమనికలు', 'చిత్ర శీర్షిక', 'చిత్ర వివరాలు', 'ఆ సమాచారం నా దగ్గర లేదు.'],
  Kannada: ['ಹೆಸರು', 'ಸಂಬಂಧ', 'ಇಷ್ಟದ ಹೆಸರು', 'ವಿವರಣೆ', 'ಆರೈಕೆದಾರರ ಟಿಪ್ಪಣಿ', 'ಚಿತ್ರದ ಶೀರ್ಷಿಕೆ', 'ಚಿತ್ರದ ವಿವರಗಳು', 'ಆ ಮಾಹಿತಿ ನನ್ನ ಬಳಿ ಇಲ್ಲ.'],
  Bengali: ['নাম', 'সম্পর্ক', 'পছন্দের নাম', 'বিবরণ', 'পরিচর্যাকারীর নোট', 'ছবির শিরোনাম', 'ছবির বিবরণ', 'আমার কাছে এই তথ্য নেই।'],
  Malayalam: ['പേര്', 'ബന്ധം', 'ഇഷ്ടമുള്ള പേര്', 'വിവരണം', 'പരിചാരകന്റെ കുറിപ്പ്', 'ചിത്രക്കുറിപ്പ്', 'ചിത്രത്തിന്റെ വിശദാംശങ്ങൾ', 'ആ വിവരം എന്റെ പക്കലില്ല.'],
} as const

const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })

const fields = ['name', 'relationship', 'preferredName', 'description', 'details', 'caption', 'photoDetails'] as const
type Field = typeof fields[number]
export type FamilyFacts = Partial<Record<Field, string>>

export async function factsForVoice(patientId: string, input: Record<string, unknown>): Promise<FamilyFacts> {
  const kind = choice(input, 'familyType', ['member', 'photo'])
  const id = uuid(input.familyId, 'family or photo ID')
  const query = kind === 'member'
    ? 'SELECT name, relationship, preferred_name AS "preferredName", description, details FROM family_members WHERE patient_id = $1 AND id = $2'
    : 'SELECT caption, details AS "photoDetails" FROM family_photos WHERE patient_id = $1 AND id = $2'
  const { rows: [record] } = await database.query<FamilyFacts>(query, [patientId, id])
  if (!record) throw new ApiError(404, 'These family details are unavailable.')
  return Object.fromEntries(fields.flatMap(field => {
    const value = record[field]
    return typeof value === 'string' && value.trim() && value.length <= 1000 ? [[field, value.trim()]] : []
  }))
}

export function familyUnavailable(language: VoiceLanguage) {
  return labels[language][7]
}

function labelled(field: Field, value: string, language: VoiceLanguage) {
  return `${labels[language][fields.indexOf(field)]}: ${value}`
}

export function familyReadout(facts: FamilyFacts, language: VoiceLanguage) {
  return fields.flatMap(field => facts[field] ? [labelled(field, facts[field], language)] : []).join('\n') || familyUnavailable(language)
}

export function groundedFamilyReply(content: unknown, facts: FamilyFacts, language: VoiceLanguage) {
  if (typeof content !== 'string' || content.length > 1600) return familyUnavailable(language)
  try {
    const { field, quote } = JSON.parse(content) as { field?: Field; quote?: string }
    const saved = field && fields.includes(field) ? facts[field] : undefined
    if (field && saved && typeof quote === 'string' && quote.trim() === quote &&
        quote.length > 0 && quote.length <= 300 &&
        (saved === quote || [...sentenceSegmenter.segment(saved)].some(({ segment }) => segment.trim() === quote))) {
      return labelled(field, quote, language)
    }
  } catch { /* A missing or invalid selection must never become spoken content. */ }
  return familyUnavailable(language)
}
