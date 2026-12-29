import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { meetingStates, meetingWheres } from "../meeting-lists"

import { minutesFormEnum } from "./minutes-form"
import { workbookEnum } from "./phases"

export const meetingStateEnum = pgEnum("meeting_state", meetingStates)

export const meetingWhereEnum = pgEnum("meeting_where", meetingWheres)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// A meeting of a project that the leader or the supervisor planned (server/meetings/).
// The workbook is the phase it belongs to, or none for Project setup. Like minutes, it
// must not refer to the phase's row, which a change of route deletes.
export const meetings = pgTable(
  "meetings",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    // Sent by the dialog that made it, so pressing Save twice makes one.
    dialogId: uuid("dialog_id").notNull().unique(),
    state: meetingStateEnum().notNull().default("planned"),
    // Goes up with every change. A change carries the one the person saw.
    version: integer().notNull().default(1),
    // The version of the invitation, for calendars. The first one sent has 0, and every
    // change and the cancellation of a confirmed meeting add 1.
    sequence: integer().notNull().default(0),
    workbook: workbookEnum(),
    form: minutesFormEnum().notNull(),
    title: text().notNull(),
    // The day and the times as they were typed, in the zone beside them. The moment in
    // UTC is worked out (lib/meetings/meeting.ts).
    date: date({ mode: "string" }).notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    timeZone: text("time_zone").notNull(),
    where: meetingWhereEnum().notNull(),
    // One of the two, whichever fits `where`.
    link: text(),
    place: text(),
    agenda: text().notNull().default(""),
    plannedBy: personColumn("planned_by").notNull(),
    plannedAt: timeColumn("planned_at").notNull(),
    confirmedBy: personColumn("confirmed_by"),
    confirmedAt: timeColumn("confirmed_at"),
    // Whom its draft minutes were made with.
    facilitatorId: personColumn("facilitator_id"),
    noteTakerId: personColumn("note_taker_id"),
    cancelledBy: personColumn("cancelled_by"),
    cancelledAt: timeColumn("cancelled_at"),
    cancelReason: text("cancel_reason"),
  },
  (table) => [
    index("meetings_project_idx").on(table.projectId),
    check("meetings_not_system", notSystemPerson(table.plannedBy)),
    check("meetings_title", sql`char_length(${table.title}) BETWEEN 1 AND 200`),
    check("meetings_agenda", sql`char_length(${table.agenda}) <= 2000`),
    // Notes that nobody planned.
    check("meetings_form", sql`${table.form} <> 'MIN_BLANK_PAD'`),
    check(
      "meetings_times",
      sql`${table.startsAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND ${table.endsAt} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND ${table.endsAt} > ${table.startsAt}`
    ),
    check(
      "meetings_where",
      sql`(${table.where} = 'online') = (${table.link} IS NOT NULL)
        AND (${table.where} = 'in_person') = (${table.place} IS NOT NULL)
        AND (${table.link} IS NULL OR (${table.link} ~* '^https://' AND char_length(${table.link}) <= 2000))
        AND (${table.place} IS NULL OR char_length(${table.place}) BETWEEN 1 AND 200)`
    ),
    check(
      "meetings_confirmed",
      sql`(${table.state} = 'planned') = (${table.confirmedAt} IS NULL)
        AND num_nonnulls(${table.confirmedBy}, ${table.confirmedAt}, ${table.facilitatorId}, ${table.noteTakerId}) IN (0, 4)`
    ),
    // As text: a migration cannot use a new value of an enum it has just added.
    check(
      "meetings_cancelled",
      sql`(${table.state}::text = 'cancelled') = (${table.cancelledAt} IS NOT NULL)
        AND num_nonnulls(${table.cancelledBy}, ${table.cancelledAt}, ${table.cancelReason}) IN (0, 3)
        AND (${table.cancelReason} IS NULL OR char_length(${table.cancelReason}) BETWEEN 1 AND 500)`
    ),
  ]
)

export type Meeting = typeof meetings.$inferSelect

// Who is invited to a meeting.
export const meetingPeople = pgTable(
  "meeting_people",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    personId: personColumn("person_id").notNull(),
    // The sequence of the last email meant for them, saved with the change it is about.
    // Whether it arrived is in the email log. Empty until the meeting is confirmed.
    lastSequence: integer("last_sequence"),
    // The one they were invited with. A later one is an update.
    invitedSequence: integer("invited_sequence"),
  },
  (table) => [primaryKey({ columns: [table.meetingId, table.personId] })]
)
