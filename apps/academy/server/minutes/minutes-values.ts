import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { asc, eq } from "drizzle-orm"

import {
  minutesAttendees,
  minutesItems,
  type MeetingMinutes,
  type MinutesAttendee,
  type MinutesItem,
} from "@/db/schema"
import type { MinutesItemKind } from "@/db/minutes-lists"
import { tableOf } from "@/lib/gate"
import type { MinutesForm } from "@/lib/minutes/form"
import { textIn } from "@/lib/minutes/rows"
import { PENDING, SIGN_OFF, SIGNED_TABLE } from "@/lib/minutes/sign-off"

// Between the tables and the form, which holds everything by its fields' keys.

export type StoredMinutes = {
  minutes: MeetingMinutes
  attendees: MinutesAttendee[]
  items: MinutesItem[]
}

export async function withRows(
  database: Reader,
  minutes: MeetingMinutes
): Promise<StoredMinutes> {
  const attendees = await database
    .select()
    .from(minutesAttendees)
    .where(eq(minutesAttendees.minutesId, minutes.id))
    .orderBy(asc(minutesAttendees.place))

  const items = await database
    .select()
    .from(minutesItems)
    .where(eq(minutesItems.minutesId, minutes.id))
    .orderBy(asc(minutesItems.place))

  return { minutes, attendees, items }
}

type Cell = "statement" | "reason" | "link" | "personId" | "date" | "priority"

// Each table every form has: the key its rows' cells have in the form.
export const itemTables = [
  {
    table: "decisions",
    kind: "decision",
    cells: { statement: "decision", reason: "why", link: "link" },
    hasStatus: false,
  },
  {
    table: "parked",
    kind: "parked",
    cells: {
      statement: "topic",
      reason: "reason",
      personId: "owner",
      date: "targetDate",
    },
    hasStatus: true,
  },
  {
    table: "tasks",
    kind: "task",
    cells: {
      statement: "action",
      link: "link",
      personId: "assignee",
      date: "dueDate",
      priority: "priority",
    },
    hasStatus: true,
  },
] as const satisfies {
  table: string
  kind: MinutesItemKind
  cells: Partial<Record<Cell, string>>
  hasStatus: boolean
}[]

// Without what is empty, as the form sends it.
const filled = (cells: Record<string, JsonObject[string] | undefined>) =>
  Object.fromEntries(
    Object.entries(cells).filter(
      (entry): entry is [string, JsonObject[string]] =>
        entry[1] !== undefined && entry[1] !== null && entry[1] !== ""
    )
  )

const itemRow = (
  item: MinutesItem,
  { cells, hasStatus }: (typeof itemTables)[number]
): JsonObject => ({
  id: item.id,
  ...filled({
    ...Object.fromEntries(
      Object.entries(cells).map(([column, key]) => [
        key,
        // SAFETY: `cells` names columns of the table.
        item[column as Cell],
      ])
    ),
    ...(hasStatus && { status: item.status }),
  }),
})

// The rows of the attendance. A person of the app is held by their ID, and a guest by
// the name that was typed.
const attendeeRow = (attendee: MinutesAttendee): JsonObject =>
  filled({
    name: attendee.personId ?? attendee.name,
    role: attendee.role,
    attendance: attendee.attendance,
    notes: attendee.notes,
  })

// The answers of a form, each question of a defense with its sign-off.
const answersOf = ({ form, answers, signOffs }: MeetingMinutes): JsonObject =>
  form !== "MIN_SUPERVISOR_DEFENSE" || answers[SIGNED_TABLE] === undefined
    ? answers
    : {
        ...answers,
        [SIGNED_TABLE]: tableOf(answers, SIGNED_TABLE).map((row) => ({
          ...row,
          [SIGN_OFF]: signOffs[textIn(row, "id")]?.value ?? PENDING,
        })),
      }

// What the form holds, with the highest number each table gave.
export function valuesOf({
  minutes,
  attendees,
  items,
}: StoredMinutes): JsonObject {
  return {
    ...filled({
      title: minutes.title,
      date: minutes.date,
      start: minutes.startsAt,
      end: minutes.endsAt,
      zone: minutes.timeZone,
      facilitator: minutes.facilitatorId,
      noteTaker: minutes.noteTakerId,
      recordingLink: minutes.recordingLink,
    }),
    recordingAgreed: minutes.isRecordingAgreed,
    ...answersOf(minutes),
    attendance: attendees.map(attendeeRow),
    ...Object.fromEntries(
      itemTables.map((each) => [
        each.table,
        items
          .filter(({ kind }) => kind === each.kind)
          .map((item) => itemRow(item, each)),
      ])
    ),
    lastDecision: minutes.lastDecision,
    lastParked: minutes.lastParked,
    lastTask: minutes.lastTask,
  }
}

// The same for the audit log: the attendance by the names in it, and without the
// numbers, which are the app's own count.
export const auditedValues = (
  { definition }: Pick<MinutesForm, "definition">,
  stored: StoredMinutes
): JsonObject => {
  const counts = new Set(
    definition.fields.flatMap(({ key, hidden }) => (hidden ? [key] : []))
  )

  return Object.fromEntries(
    Object.entries({
      ...valuesOf(stored),
      attendance: stored.attendees.map((attendee) => ({
        ...attendeeRow(attendee),
        name: attendee.name,
      })),
    }).filter(([key]) => !counts.has(key))
  )
}

// What each link of the minutes was called when it was picked.
export const linkNamesOf = ({ minutes, items }: StoredMinutes) => ({
  ...minutes.linkNames,
  ...Object.fromEntries(
    items.flatMap(({ link, linkName }) =>
      link !== null && linkName !== null ? [[link, linkName]] : []
    )
  ),
})
