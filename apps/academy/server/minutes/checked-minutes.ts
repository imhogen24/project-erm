import type { JsonObject } from "@imhogen/engine/db/schema"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import {
  validateAgainst,
  ValidationError,
  type FieldError,
} from "@imhogen/engine/records/validate"
import { z } from "zod"

import type { MinutesAttendee, MinutesItem, ServiceTrack } from "@/db/schema"
import { attendances, itemPriorities, itemStatuses } from "@/db/minutes-lists"
import { tableOf } from "@/lib/gate"
import { linkColumns, type MinutesForm } from "@/lib/minutes/form"
import { isZone } from "@/lib/minutes/meeting-time"
import { readLink, type LinkTarget } from "@/lib/minutes/record-link"
import { textIn } from "@/lib/minutes/rows"

import { checkedPicks } from "./checked-picks"
import { rolesInFull, type MinutesPeople } from "./minutes-people"
import {
  itemTables,
  linkNamesOf,
  valuesOf,
  type StoredMinutes,
} from "./minutes-values"
import { titleProblem } from "./title"

// What a save sends, checked and in the shape of the tables. The form checks its fields
// as a screen's; what only the server knows is checked here: who is on the project, what
// can be linked, and who may be taken off the attendance.

type Known = {
  stored: StoredMinutes
  people: MinutesPeople
  targets: readonly LinkTarget[]
  track: ServiceTrack
  // Who saves, and when.
  by: string
  now: Date
}

const lastGiven = z.number().catch(0)

const oneOf = <Option extends string>(
  options: readonly Option[],
  text: string
) => options.find((option) => option === text) ?? null

function checkedPeople(
  values: JsonObject,
  { stored, people }: Known
): FieldError[] {
  const before = valuesOf(stored)

  const isIn = (list: MinutesPeople["everyone"], id: string) =>
    list.some((person) => person.id === id)

  const message = "Pick someone from the list."

  // Somebody who left since they were picked stays.
  const fields = (
    [
      ["facilitator", people.members],
      ["noteTaker", people.noteTakers],
    ] as const
  ).flatMap(([field, list]) => {
    const id = textIn(values, field)

    return id === "" || id === before[field] || isIn(list, id)
      ? []
      : [{ field, message }]
  })

  const cells = (
    [
      ["parked", "owner"],
      ["tasks", "assignee"],
    ] as const
  ).flatMap(([field, column]) => {
    const were = tableOf(before, field)

    return tableOf(values, field).flatMap((row, index) => {
      const id = textIn(row, column)

      return id === "" ||
        isIn(people.members, id) ||
        were.some((each) => each.id === row.id && each[column] === id)
        ? []
        : [{ field, row: index, column, message }]
    })
  })

  return [...fields, ...cells]
}

type Attendance = {
  attendees: Omit<MinutesAttendee, "minutesId">[]
  problems: FieldError[]
}

function checkedAttendance(
  values: JsonObject,
  { stored, people }: Known
): Attendance {
  const problems: FieldError[] = []
  const met = new Set<string>()

  const attendees = tableOf(values, "attendance").map((row, place) => {
    const name = textIn(row, "name").trim()

    const said = {
      place,
      attendance: oneOf(attendances, textIn(row, "attendance")),
      notes: textIn(row, "notes"),
    }

    if (!isUuid(name)) {
      return {
        ...said,
        personId: null,
        isFromTeam: false,
        name,
        role: textIn(row, "role"),
      }
    }

    const wrong = (message: string) =>
      problems.push({
        field: "attendance",
        row: place,
        column: "name",
        message,
      })

    if (met.has(name)) {
      wrong("This person is in the list already.")
    }

    met.add(name)

    const was = stored.attendees.find(({ personId }) => personId === name)
    const person = people.everyone.find(({ id }) => id === name)

    if (!was && !person) {
      wrong("Pick someone from the list, or type a name.")
    }

    // The name and the role stay as they were when the row was made.
    return {
      ...said,
      personId: name,
      isFromTeam: was?.isFromTeam ?? false,
      name: was?.name ?? person?.name ?? "",
      role: was?.role ?? rolesInFull(person?.roles ?? []),
    }
  })

  const isGone = stored.attendees.some(
    ({ personId, isFromTeam }) =>
      isFromTeam &&
      personId !== null &&
      !met.has(personId) &&
      people.everyone.some(({ id }) => id === personId)
  )

  if (isGone) {
    problems.push({
      field: "attendance",
      message: "Someone from the team can be removed only once they left.",
    })
  }

  return { attendees, problems }
}

function checkedLinks(
  form: MinutesForm,
  values: JsonObject,
  { stored, targets }: Known
) {
  const were = new Map(
    Object.entries(linkNamesOf(stored)).filter(([link]) => readLink(link))
  )

  const now = new Map(targets.map(({ link, name }) => [link, name]))
  const problems: FieldError[] = []

  // The name a link had when it was picked first.
  const nameOf = (link: string) => were.get(link) ?? now.get(link)

  for (const field of linkColumns(form)) {
    tableOf(values, field).forEach((row, index) => {
      const link = textIn(row, "link")

      if (link !== "" && nameOf(link) === undefined) {
        problems.push({
          field,
          row: index,
          column: "link",
          message: "Pick a record from the list.",
        })
      }
    })
  }

  return { nameOf, problems }
}

// The minutes as they are once saved. Throws with everything that is wrong.
export function checkedMinutes(
  form: MinutesForm,
  values: JsonObject,
  known: Known
): StoredMinutes {
  const { stored, by, now } = known
  const checked = validateAgainst(form.definition, values, { forSubmit: false })

  if (!checked.ok) {
    throw new ValidationError(checked.errors)
  }

  const next = withIdsGivenBy(form.definition, valuesOf(stored), values)
  const zone = textIn(next, "zone")
  const { attendees, problems: ofAttendance } = checkedAttendance(next, known)
  const { nameOf, problems: ofLinks } = checkedLinks(form, next, known)

  const picks = checkedPicks(
    form,
    next,
    { answers: stored.minutes.answers, names: stored.minutes.linkNames },
    { students: known.people.students, track: known.track }
  )

  const problems = [
    ...titleProblem(textIn(next, "title")),
    ...(zone === "" || isZone(zone)
      ? []
      : [{ field: "zone", message: "Pick a time zone from the list." }]),
    ...checkedPeople(next, known),
    ...ofAttendance,
    ...ofLinks,
    ...picks.problems,
  ]

  if (problems.length > 0) {
    throw new ValidationError(problems)
  }

  const { minutes } = stored

  const items = itemTables.flatMap(({ table, kind, cells, hasStatus }) =>
    tableOf(next, table).map((row, place): MinutesItem => {
      const id = textIn(row, "id")

      const cell = (column: string) => {
        const key = Object.entries(cells).find(([each]) => each === column)?.[1]

        return key ? textIn(row, key) : ""
      }

      const link = cell("link") || null

      const status = hasStatus
        ? oneOf(itemStatuses, textIn(row, "status"))
        : null

      const isResolved = status === "Resolved"
      const was = stored.items.find((each) => each.id === id)

      return {
        minutesId: minutes.id,
        id,
        kind,
        place,
        statement: cell("statement"),
        reason: cell("reason"),
        link,
        linkName: link && nameOf(link)!,
        personId: cell("personId") || null,
        date: cell("date") || null,
        priority: oneOf(itemPriorities, cell("priority")),
        status,
        resolvedAt: isResolved ? (was?.resolvedAt ?? now) : null,
        // Null for one resolved before this was kept, too.
        resolvedBy: isResolved ? (was?.resolvedAt ? was.resolvedBy : by) : null,
      }
    })
  )

  const answers = Object.fromEntries(
    form.own.flatMap((key) =>
      next[key] === undefined ? [] : [[key, next[key]]]
    )
  )

  const links = linkColumns(form)
    .filter((table) => form.own.includes(table))
    .flatMap((table) => tableOf(answers, table))
    .map((row) => textIn(row, "link"))
    .filter((link) => link !== "")

  const last = (key: string) => lastGiven.parse(next[key])

  return {
    minutes: {
      ...minutes,
      title: textIn(next, "title").trim(),
      date: textIn(next, "date") || null,
      startsAt: textIn(next, "start") || null,
      endsAt: textIn(next, "end") || null,
      timeZone: zone || null,
      facilitatorId: textIn(next, "facilitator") || null,
      noteTakerId: textIn(next, "noteTaker") || null,
      recordingLink: textIn(next, "recordingLink").trim(),
      isRecordingAgreed: next.recordingAgreed === true,
      answers,
      linkNames: {
        ...Object.fromEntries(links.map((link) => [link, nameOf(link)!])),
        ...picks.names,
      },
      lastDecision: last("lastDecision"),
      lastParked: last("lastParked"),
      lastTask: last("lastTask"),
    },
    attendees: attendees.map((attendee) => ({
      ...attendee,
      minutesId: minutes.id,
    })),
    items,
  }
}
