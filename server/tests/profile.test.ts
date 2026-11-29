import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError } from '../api-validation.ts'
import { profileValues } from '../patient-settings.ts'

const profile = {
  timezone: 'Asia/Kolkata',
  primaryLanguage: 'Tamil',
  additionalLanguages: ['English'],
  preferredName: 'Meena',
  gender: 'Female',
  notes: '',
  speakingStyle: '',
  pace: 'Slow',
  responseLength: 'Short',
  addressStyle: '',
  favoriteTopics: '',
  avoidTopics: '',
  textSize: 'Large',
  voiceSpeed: 'Slow',
  simpleInterface: true,
  reducedAnimation: false,
  highContrast: false,
}

test('validates and preserves patient contact and emergency-contact fields', () => {
  const values = profileValues({
    name: 'Meenakshi',
    dateOfBirth: '1953-05-01',
    phone: '+91 98765 43210',
    email: 'meena@example.com',
    address: 'Chennai',
    emergencyContacts: [{ name: 'Kavitha', relationship: 'Daughter', phone: '+91 98765 43211' }],
    profile,
  })

  assert.equal(values[3], '+91 98765 43210')
  assert.equal(values[6], '1953-05-01')
  assert.deepEqual(JSON.parse(String(values[7])), [
    { name: 'Kavitha', relationship: 'Daughter', phone: '+91 98765 43211', email: '' },
  ])
})

test('rejects duplicate emergency-contact numbers and malformed dates', () => {
  const base = { name: 'Meenakshi', profile }
  assert.throws(() => profileValues({
    ...base,
    emergencyContacts: [
      { name: 'Kavitha', relationship: 'Daughter', phone: '+91 98765 43211' },
      { name: 'Arjun', relationship: 'Son', phone: '+91 (98765) 43211' },
    ],
  }), (error: unknown) => error instanceof ApiError && error.status === 400)
  assert.throws(() => profileValues({ ...base, dateOfBirth: '1953-02-31' }),
    (error: unknown) => error instanceof ApiError && error.status === 400)
  assert.throws(() => profileValues({ ...base, phone: '-------' }),
    (error: unknown) => error instanceof ApiError && error.status === 400)
})
