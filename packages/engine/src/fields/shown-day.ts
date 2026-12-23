const dayShown = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

// A system-filled date as the date picker shows one, such as 21 May 2027;
// anything that is not a stored day stays as it is.
export function shownDay(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text
  }

  const day = new Date(`${text}T00:00:00Z`)

  return Number.isNaN(day.getTime()) ? text : dayShown.format(day)
}
