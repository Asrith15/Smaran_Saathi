import { useSyncExternalStore } from 'react'
import { interfaceText } from '../server/ui-messages'
import { languageTags, savedLanguage } from './spoken-guidance'
import { voiceLabel } from './voice-labels'

function subscribe(listener: () => void) {
  window.addEventListener('smaran-language', listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener('smaran-language', listener)
    window.removeEventListener('storage', listener)
  }
}

export function useLanguage() {
  const selected = useSyncExternalStore(subscribe, savedLanguage, () => undefined)
  const language = selected ?? 'English'
  const locale = languageTags[language]
  return { selected, language, locale, t: (value: string) => voiceLabel(language, interfaceText(language, value)) }
}
