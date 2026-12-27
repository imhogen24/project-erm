// When a meeting is: a day and a time as people typed them, in a named zone.

export const DEFAULT_ZONE = "Africa/Accra"

export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone })

    return zone !== ""
  } catch {
    return false
  }
}

// The zone, or Ghana's where a browser gives none that is known.
export const zoneOr = (zone: string | undefined) =>
  zone !== undefined && isZone(zone) ? zone : DEFAULT_ZONE

// Every zone of the world, in the order of the alphabet. The browser leaves UTC out.
export const allZones = (): string[] =>
  [
    ...new Set([...Intl.supportedValuesOf("timeZone"), DEFAULT_ZONE, "UTC"]),
  ].toSorted()

function clockOf(at: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at)

  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((each) => each.type === type)!.value

  return {
    day: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  }
}

// The day it is in a zone, such as 2026-11-28.
export const dayIn = (at: Date, zone: string) => clockOf(at, zone).day

const asUtc = (day: string, time: string) => Date.parse(`${day}T${time}:00Z`)

// The moment in UTC. Undefined while a part is missing or cannot be read.
export function momentOf({
  date,
  time,
  zone,
}: {
  date: string | null
  time: string | null
  zone: string | null
}): Date | undefined {
  const wanted = date && time ? asUtc(date, time) : Number.NaN

  if (Number.isNaN(wanted) || !zone || !isZone(zone)) {
    return undefined
  }

  // How far the zone is from UTC depends on the moment, which is what is asked. The
  // second look is for a guess on the other side of a change of the clocks.
  let guess = wanted

  for (let look = 0; look < 2; look++) {
    const seen = clockOf(new Date(guess), zone)

    guess += wanted - asUtc(seen.day, seen.time)
  }

  return new Date(guess)
}

// Minutes since midnight for "11:30". Undefined for anything else.
export function minuteOfDay(time: string): number | undefined {
  const [, hour, minute] = /^(\d{2}):(\d{2})$/.exec(time) ?? []

  return hour === undefined ? undefined : Number(hour) * 60 + Number(minute)
}
