import { z } from "zod"

import { meetingWheres, type MeetingWhere } from "@/db/meeting-lists"
import { workbooks, type Workbook } from "@/db/workbook-list"
import { formNames, type MinutesFormCode } from "@/lib/minutes/form-names"
import { isZone } from "@/lib/minutes/meeting-time"
import { isSecureAddress } from "@/lib/minutes/problems"

import { hasStarted, lengthOf } from "./meeting"

// What the dialog Plan a meeting asks, and what is wrong with an answer. The dialog and
// the server read the same rules.

// Blank page is for notes that nobody planned, so it is no kind of meeting.
export const meetingForms = [
  "MIN_DISCOVERY",
  "MIN_KICKOFF",
  "MIN_TEAM_SYNC",
  "MIN_TECH_REVIEW",
  "MIN_SUPERVISOR_DEFENSE",
] as const satisfies readonly MinutesFormCode[]

export type MeetingForm = (typeof meetingForms)[number]

export const meetingFormOptions = meetingForms.map((value) => ({
  value,
  label: formNames[value],
}))

// The form that needs everyone, so every student is invited.
export const KICKOFF: MeetingForm = "MIN_KICKOFF"

// Project setup has no workbook, and a list's option needs a value.
export const SETUP = "setup"

export const LONGEST_MEETING_TITLE = 200

export const LONGEST_PLACE = 200

export const LONGEST_AGENDA = 2000

const LONGEST_LINK = 2000

export const meetingMessages = {
  title: "Enter a title.",
  titleLength: `Use at most ${LONGEST_MEETING_TITLE} characters.`,
  belongsTo: "Pick what the meeting belongs to.",
  form: "Pick the kind of meeting.",
  date: "Pick the date.",
  start: "Enter the start.",
  end: "Enter the end.",
  timeZone: "Pick the time zone.",
  where: "Pick where it is.",
  endFirst: "The end must be after the start.",
  startPassed: "The start has passed. Pick a later time.",
  link: "Enter a link that starts with https://",
  linkLength: `Use at most ${LONGEST_LINK} characters.`,
  place: "Enter the place.",
  placeLength: `Use at most ${LONGEST_PLACE} characters.`,
  agendaLength: `Use at most ${LONGEST_AGENDA} characters.`,
  twoPeople: "Pick at least two people.",
  noStudent: "Pick at least one student.",
  kickoff: "A kick-off needs every student. Change the people.",
  someoneLeft: "Someone here is no longer on the project. Change the people.",
  noNewMinutes:
    "This phase takes no new minutes. Change what the meeting belongs to.",
} as const

// Someone who can be invited now.
export type Invitable = {
  id: string
  name: string
  // In full, such as "Design Lead".
  role: string
  isStudent: boolean
}

// What is wrong with the people of a meeting, given who can be invited now.
export function peopleProblem(
  { form, people }: { form: string; people: readonly string[] },
  invitable: readonly Invitable[]
): string | undefined {
  const picked = new Set(people)
  const students = invitable.filter(({ isStudent }) => isStudent)

  if (people.some((id) => invitable.every((each) => each.id !== id))) {
    return meetingMessages.someoneLeft
  }

  if (picked.size < 2) {
    return meetingMessages.twoPeople
  }

  if (students.every(({ id }) => !picked.has(id))) {
    return meetingMessages.noStudent
  }

  return form === KICKOFF && students.some(({ id }) => !picked.has(id))
    ? meetingMessages.kickoff
    : undefined
}

// Whose tile is ticked and cannot be unticked: whoever planned the meeting, and every
// student of a kick-off.
export const isLockedIn = (
  { id, isStudent }: Pick<Invitable, "id" | "isStudent">,
  { form, plannerId }: { form: string; plannerId: string }
) => id === plannerId || (form === KICKOFF && isStudent)

// The people a dialog shows as ticked. Someone who left since they were ticked has no
// tile any more, and is no longer one of them.
export const tickedPeople = (
  at: { form: string; plannerId: string; people: readonly string[] },
  invitable: readonly Invitable[]
): string[] =>
  invitable.flatMap((person) =>
    isLockedIn(person, at) || at.people.includes(person.id) ? person.id : []
  )

const typed = z.string().trim()

const isPlace = (value: string): value is Workbook | typeof SETUP =>
  value === SETUP || workbooks.some((workbook) => workbook === value)

const isMeetingForm = (value: string): value is MeetingForm =>
  meetingForms.some((form) => form === value)

const isWhere = (value: string): value is MeetingWhere =>
  meetingWheres.some((where) => where === value)

const isDay = (value: string) => z.iso.date().safeParse(value).success

const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

type People = { form: string; people: readonly string[] }

// Everything is checked at once, so one missing answer hides no other mistake. The dialog
// also gives what is wrong with the people; the server asks that of the project itself.
export const meetingFields = (
  now: () => Date,
  wrongWithPeople: (at: People) => string | undefined = () => undefined
) =>
  z
    .object({
      title: typed,
      belongsTo: typed,
      form: typed,
      date: typed,
      start: typed,
      end: typed,
      timeZone: typed,
      where: typed,
      link: typed,
      place: typed,
      agenda: typed,
      // Their IDs. Who may be among them depends on the project (peopleProblem).
      people: z.array(z.string()),
    })
    .transform((values, context) => {
      const { belongsTo, form, where, date, start, end, timeZone } = values

      const wrong = (path: keyof typeof values, message: string) => {
        context.addIssue({
          code: "custom",
          path: [path],
          message,
          input: values[path],
        })
      }

      if (values.title === "") {
        wrong("title", meetingMessages.title)
      } else if (values.title.length > LONGEST_MEETING_TITLE) {
        wrong("title", meetingMessages.titleLength)
      }

      if (!isDay(date)) {
        wrong("date", meetingMessages.date)
      }

      if (!isZone(timeZone)) {
        wrong("timeZone", meetingMessages.timeZone)
      }

      if (!isTime(start)) {
        wrong("start", meetingMessages.start)
      } else if (
        isDay(date) &&
        hasStarted({ date, startsAt: start, endsAt: end, timeZone }, now())
      ) {
        wrong("start", meetingMessages.startPassed)
      }

      if (!isTime(end)) {
        wrong("end", meetingMessages.end)
      } else if (
        isTime(start) &&
        lengthOf({ startsAt: start, endsAt: end }) <= 0
      ) {
        wrong("end", meetingMessages.endFirst)
      }

      if (where === "online") {
        if (!isSecureAddress(values.link) || /\s/.test(values.link)) {
          wrong("link", meetingMessages.link)
        } else if (values.link.length > LONGEST_LINK) {
          wrong("link", meetingMessages.linkLength)
        }
      }

      if (where === "in_person") {
        if (values.place === "") {
          wrong("place", meetingMessages.place)
        } else if (values.place.length > LONGEST_PLACE) {
          wrong("place", meetingMessages.placeLength)
        }
      }

      if (values.agenda.length > LONGEST_AGENDA) {
        wrong("agenda", meetingMessages.agendaLength)
      }

      const peopleWrong = wrongWithPeople(values)

      if (peopleWrong) {
        wrong("people", peopleWrong)
      }

      if (!isPlace(belongsTo)) {
        wrong("belongsTo", meetingMessages.belongsTo)
      }

      if (!isMeetingForm(form)) {
        wrong("form", meetingMessages.form)
      }

      if (!isWhere(where)) {
        wrong("where", meetingMessages.where)
      }

      if (!isPlace(belongsTo) || !isMeetingForm(form) || !isWhere(where)) {
        return z.NEVER
      }

      return {
        title: values.title,
        workbook: belongsTo === SETUP ? null : belongsTo,
        form,
        date,
        startsAt: start,
        endsAt: end,
        timeZone,
        where,
        // Only the one that fits is kept.
        link: where === "online" ? values.link : null,
        place: where === "in_person" ? values.place : null,
        agenda: values.agenda,
        people: [...new Set(values.people)],
      }
    })

export type MeetingValues = z.input<ReturnType<typeof meetingFields>>

export type MeetingAnswers = z.output<ReturnType<typeof meetingFields>>

export const meetingFieldNames = [
  "title",
  "belongsTo",
  "form",
  "date",
  "start",
  "end",
  "timeZone",
  "where",
  "link",
  "place",
  "agenda",
  "people",
] as const satisfies readonly (keyof MeetingValues)[]
