// Days as whole numbers, for screens that place things on a calendar or sort them by day. A day
// number counts the days since Jan 1, 1970, in local time, so one day is one step whatever the clock
// change. Dates from the database go through dayNumber; dateOfDay turns a day back into a time.
const DAY_MS = 86_400_000

export const dayNumber = (at: Date | string | number): number => {
  const d = new Date(at)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
}

// A date column ("2026-10-30") is a day, not a moment: read it as that day wherever you are.
export const dayOfDate = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number)
  return Math.round(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / DAY_MS)
}

// Local midnight of a day number, plus some minutes, in epoch ms.
export const dateOfDay = (day: number, minutes = 0): number => {
  const d = new Date(day * DAY_MS)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, minutes).getTime()
}

export const todayNumber = (): number => dayNumber(new Date())

// Minutes since midnight, now.
export const nowMinutes = (): number => {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}
