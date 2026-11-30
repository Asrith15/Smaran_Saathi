export type Caregiver = {
  id: string; name: string; email: string; active: boolean
  phone?: string; address?: string; imageVersion?: string | null; imageUrl?: string; version?: number
}
export type EmergencyContact = { name: string; relationship: string; phone: string; email?: string }
export type DemoPatient = {
  id: string; name: string; age?: number; city: string; profile?: PatientPreferences
  dateOfBirth?: string | null; phone?: string; email?: string; address?: string
  emergencyContacts?: EmergencyContact[]; imageVersion?: string | null; imageUrl?: string; version?: number
  photo?: File | null; removeImage?: boolean
}

export const languages = ['English', 'Tamil', 'Hindi', 'Kannada', 'Telugu', 'Malayalam', 'Bengali'] as const
type Language = typeof languages[number]

export type PatientPreferences = {
  preferredName: string
  gender: string
  primaryLanguage: Language
  additionalLanguages: Language[]
  timezone: string
  notes: string
  speakingStyle: string
  pace: string
  responseLength: string
  addressStyle: string
  favoriteTopics: string
  avoidTopics: string
  textSize: string
  voiceSpeed: string
  simpleInterface: boolean
  reducedAnimation: boolean
  highContrast: boolean
}

export const defaultPreferences: PatientPreferences = {
  preferredName: '', gender: '', primaryLanguage: 'English', additionalLanguages: [],
  timezone: 'Asia/Kolkata', notes: '', speakingStyle: '', pace: 'Normal',
  responseLength: 'Short', addressStyle: '', favoriteTopics: '', avoidTopics: '',
  textSize: 'Normal', voiceSpeed: 'Normal', simpleInterface: true,
  reducedAnimation: false, highContrast: false,
}

export const demoPatientId = 'meenakshi'

export const demoPatients: DemoPatient[] = [
  {
    id: demoPatientId,
    name: 'Meenakshi Subramanian',
    age: 72,
    city: 'Chennai, India',
    profile: {
      ...defaultPreferences,
      preferredName: 'Meena Paati',
      gender: 'Female',
      primaryLanguage: 'Tamil',
      additionalLanguages: ['English'],
      notes: 'Understands basic English. Daughter: Kavitha. Son: Arjun.',
      speakingStyle: 'Warm, gentle, patient, respectful, and familiar',
      pace: 'Slow',
      responseLength: 'Short',
      addressStyle: 'Use “Meena Paati” with an affectionate and respectful tone.',
      favoriteTopics: 'Family, old Tamil songs, gardening, cooking, temple festivals, memories of Chennai',
      textSize: 'Large',
      voiceSpeed: 'Slow',
      reducedAnimation: true,
    },
  },
]
