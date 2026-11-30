const locales: Record<string, string> = {
  English: 'en-IN', Tamil: 'ta-IN', Telugu: 'te-IN', Malayalam: 'ml-IN', Kannada: 'kn-IN', Hindi: 'hi-IN', Bengali: 'bn-IN',
}

export function localeFor(language: string) {
  return locales[language] ?? locales.English
}

export function localClockLabel(time: string, language: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || language === 'English') return time
  return new Intl.DateTimeFormat(localeFor(language), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
    .format(new Date('2000-01-01T' + time + ':00Z'))
}
