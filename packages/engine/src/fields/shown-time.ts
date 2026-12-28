const NOON = 12

// A stored time as the time box shows one, such as 01:30 PM for 13:30; anything that is
// no stored time stays as it is.
export function shownTime(text: string) {
  const [, hours, minutes] = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text) ?? []

  if (hours === undefined || minutes === undefined) {
    return text
  }

  const hour = Number(hours)

  return `${String(hour % NOON || NOON).padStart(2, "0")}:${minutes} ${hour < NOON ? "AM" : "PM"}`
}
