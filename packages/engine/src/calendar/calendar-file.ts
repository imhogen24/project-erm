// The calendar file (.ics) an app sends with a meeting's invite. Google Calendar,
// Outlook and others read it as a meeting.

// "IMHOGEN <noreply@imhogen.com>" is sent as "noreply@imhogen.com".
export function addressOf(from: string): string {
  return /<([^>]+)>/.exec(from)?.[1] ?? from.trim()
}

// Text inside a calendar file: backslash, semicolon, comma and line breaks are
// escaped (RFC 5545, 3.3.11).
function icsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replace(/\r?\n/g, "\\n")
}

// "20261117T140000Z".
function icsTime(at: Date): string {
  return at
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")
}

// Lines longer than 75 octets are folded onto the next line, which starts
// with a space (RFC 5545, 3.1). The count is in UTF-8 bytes, and a character
// is never split.
const encoder = new TextEncoder()

function fold(line: string): string {
  const parts: string[] = []
  let current = ""
  let bytes = 0

  for (const character of line) {
    const size = encoder.encode(character).length

    if (bytes + size > 75) {
      parts.push(current)
      current = ` ${character}`
      bytes = 1 + size
    } else {
      current += character
      bytes += size
    }
  }

  parts.push(current)

  return parts.join("\r\n")
}

// A parameter such as CN is quoted, since a name may hold a comma, a colon
// or a semicolon. A quote cannot appear inside one, so it is dropped (RFC
// 5545, 3.2).
function icsParameter(value: string): string {
  return `"${value.replaceAll('"', "")}"`
}

// One word needs no quotes, and the ERM's invites have always gone without.
const plainOrQuoted = (value: string) =>
  /^\w+$/.test(value) ? value : icsParameter(value)

// What a calendar does with the file: adds or updates the meeting, or takes it out.
export type CalendarMethod = "REQUEST" | "CANCEL"

// The type of the attachment. It names the method the file has, or a mail program may
// leave a cancelled meeting where it is.
export const calendarFileType = (method: CalendarMethod = "REQUEST") =>
  `text/calendar; method=${method}; charset=UTF-8`

export type InviteEvent = {
  // Left out, it is an invite or an update of one.
  method?: CalendarMethod
  // The same for every version of one meeting, so a later invite updates it.
  uid: string
  // Goes up with each invite sent for the meeting.
  sequence: number
  start: Date
  minutes: number
  summary: string
  description: string
  location: string
  link?: string
  // The app that writes the file, such as "ERM".
  app: string
  // Whom the meeting comes from, with the name calendars show.
  organizer: { name: string; email: string }
  attendees: { name: string; email: string }[]
  // Whether calendars ask for a yes or a no, which goes to the organizer's mailbox.
  asksReply: boolean
  now: Date
}

// A calendar invite (.ics) that calendars add as a meeting request, or the file that
// takes the meeting out again.
export function calendarFile(event: InviteEvent): string {
  const method = event.method ?? "REQUEST"
  const end = new Date(event.start.getTime() + event.minutes * 60_000)

  const lines = [
    "BEGIN:VCALENDAR",
    `PRODID:-//IMHOGEN//${event.app}//EN`,
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${icsTime(event.now)}`,
    `DTSTART:${icsTime(event.start)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(event.summary)}`,
    `DESCRIPTION:${icsText(event.description)}`,
    `LOCATION:${icsText(event.location)}`,
    ...(event.link ? [`URL:${event.link}`] : []),
    `ORGANIZER;CN=${plainOrQuoted(event.organizer.name)}:mailto:${event.organizer.email}`,
    ...event.attendees.map(
      (person) =>
        `ATTENDEE;CN=${icsParameter(person.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=${event.asksReply ? "TRUE" : "FALSE"}:mailto:${person.email}`
    ),
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]

  return `${lines.map(fold).join("\r\n")}\r\n`
}
