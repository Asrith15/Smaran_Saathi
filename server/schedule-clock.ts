export function todayIn(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' }).formatToParts(now)
  const part = (type: string) => parts.find(value => value.type === type)?.value
  return { date: [part('year'), part('month'), part('day')].join('-'), weekday: part('weekday') }
}

export function scheduleClock(timeZone: string, now = new Date()) {
  const day = todayIn(timeZone, now)
  const weekday = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].indexOf(day.weekday ?? '') + 1
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  return { date: day.date, weekday, time }
}
