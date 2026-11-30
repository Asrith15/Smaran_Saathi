import {
  browserSupportsWebAuthn, startAuthentication, startRegistration,
  type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { useState } from 'react'
import { request, type StaffSession } from './api-data'
import { savedLanguage, speakGuidance } from './spoken-guidance'

export function PasskeyButton({ enroll, onLogin }: { enroll?: boolean; onLogin?: (user: StaffSession) => void }) {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  if (!window.isSecureContext || !browserSupportsWebAuthn() ||
      (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost')) return null
  const path = '/auth/passkeys/' + (enroll ? 'enroll' : 'sign-in')
  async function start() {
    setBusy(true)
    setNotice('')
    const language = savedLanguage() ?? 'English'
    try {
      if (enroll) {
        const { id, options } = await request<{ id: string; options: PublicKeyCredentialCreationOptionsJSON }>(path, { method: 'POST' })
        const response = await startRegistration({ optionsJSON: options })
        await request(path + '/finish', { method: 'POST', body: { id, response } })
        setNotice('Passkey saved on your device.')
        speakGuidance(language, 'passkeySaved')
      } else {
        const { id, options } = await request<{ id: string; options: PublicKeyCredentialRequestOptionsJSON }>(path, { method: 'POST' })
        const response = await startAuthentication({ optionsJSON: options })
        const profile = await request<StaffSession>(path + '/finish', { method: 'POST', body: { id, response } })
        speakGuidance(language, 'signedIn')
        onLogin?.(profile)
      }
    } catch {
      setNotice(enroll ? 'Could not save a passkey. Sign in again and retry.' : 'Could not sign in with this device. Try again or use the sign-in form.')
      speakGuidance(language, 'error')
    } finally {
      setBusy(false)
    }
  }
  return <div>
    <button type="button" className="button button-secondary" disabled={busy} onClick={() => void start()}>
      {busy ? 'Waiting for your device…' : enroll ? '🔑 Set up device sign-in' : '🔑 Sign in with your device'}
    </button>
    {notice && <p role="status">{notice}</p>}
  </div>
}
