import {
  notSystemPerson,
  people,
  projects,
  type JsonObject,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import {
  attendances,
  itemPriorities,
  itemStatuses,
  minutesItemKinds,
  minutesStates,
  type SetSignOff,
} from "../minutes-lists"

import { meetings } from "./meetings"
import { minutesFormEnum } from "./minutes-form"
import { workbookEnum } from "./phases"

export const minutesStateEnum = pgEnum("minutes_state", minutesStates)

export const attendanceEnum = pgEnum("minutes_attendance", attendances)

export const minutesItemKindEnum = pgEnum("minutes_item_kind", minutesItemKinds)

export const itemPriorityEnum = pgEnum("minutes_item_priority", itemPriorities)

export const itemStatusEnum = pgEnum("minutes_item_status", itemStatuses)

// The minutes of one meeting (server/minutes/). They are no record of a screen, so
// writing them never clashes with someone typing in one. The workbook is the phase
// they belong to, or none for Project setup. It must not refer to the phase's row:
// a change of route deletes that row, and the minutes stay, hidden, until the same
// phase opens again.
export const meetingMinutes = pgTable(
  "meeting_minutes",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    workbook: workbookEnum(),
    // The planned meeting they are of (server/meetings/), set as they are made and never
    // changed. Empty for minutes nobody planned. The meeting does not point back, so
    // deleting a draft never needs it.
    meetingId: uuid("meeting_id")
      .unique()
      .references(() => meetings.id, { onDelete: "restrict" }),
    form: minutesFormEnum().notNull(),
    state: minutesStateEnum().notNull().default("draft"),
    title: text().notNull(),
    // The day and the times as they were typed, in the zone beside them. The moment
    // in UTC is worked out (momentOf in lib/minutes/meeting-time.ts).
    date: date({ mode: "string" }),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    timeZone: text("time_zone"),
    facilitatorId: uuid("facilitator_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    noteTakerId: uuid("note_taker_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    recordingLink: text("recording_link").notNull().default(""),
    isRecordingAgreed: boolean("is_recording_agreed").notNull().default(false),
    // The part only this form has, by its fields' keys.
    answers: jsonb().$type<JsonObject>().notNull().default({}),
    // The supervisor's sign-offs of a defense, by the ID of the row. No other save
    // carries them (server/minutes/sign-offs.ts).
    signOffs: jsonb("sign_offs")
      .$type<Record<string, SetSignOff>>()
      .notNull()
      .default({}),
    // The name of each record the answers link to, as it was when picked, and of each
    // student of a huddle.
    linkNames: jsonb("link_names")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    // The highest number given in each table every form has, so none is given again.
    lastDecision: integer("last_decision").notNull().default(0),
    lastParked: integer("last_parked").notNull().default(0),
    lastTask: integer("last_task").notNull().default(0),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    // Once they are final, the database keeps all but the state, the approval and the
    // sign-offs as written (0019_final_minutes.sql).
    finalizedBy: uuid("finalized_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    // Everyone the minutes name by ID, with their roles then, such as "Yaw Osei (CA)",
    // as they were called when the minutes were finalized.
    personNames: jsonb("person_names")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    // The confirmed supervisor as the minutes were finalized, then whoever approved.
    supervisorName: text("supervisor_name"),
    approvedBy: uuid("approved_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
  },
  (table) => [
    index("meeting_minutes_project_idx").on(table.projectId, table.workbook),
    check("meeting_minutes_not_system", notSystemPerson(table.createdBy)),
    check("meeting_minutes_title", sql`char_length(${table.title}) <= 200`),
    check(
      "meeting_minutes_times",
      sql`${table.startsAt} ~ '^[0-2][0-9]:[0-5][0-9]$'
        AND ${table.endsAt} ~ '^[0-2][0-9]:[0-5][0-9]$'`
    ),
    check(
      "meeting_minutes_finalized",
      sql`(${table.state} = 'draft') = (${table.finalizedAt} IS NULL)
        AND (${table.finalizedAt} IS NULL) = (${table.finalizedBy} IS NULL)`
    ),
    check(
      "meeting_minutes_approved",
      sql`(${table.state} = 'approved') = (${table.approvedAt} IS NOT NULL)
        AND (${table.approvedAt} IS NULL) = (${table.approvedBy} IS NULL)`
    ),
  ]
)

export type MeetingMinutes = typeof meetingMinutes.$inferSelect

// Who was asked to the meeting, in their order. The name and the role stay as they
// were when the row was made. A guest is no person of the app.
export const minutesAttendees = pgTable(
  "meeting_minutes_attendees",
  {
    minutesId: uuid("minutes_id")
      .notNull()
      .references(() => meetingMinutes.id, { onDelete: "cascade" }),
    place: integer().notNull(),
    personId: uuid("person_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    // Copied from the team as the draft was made, so it stays while they are on it.
    isFromTeam: boolean("is_from_team").notNull().default(false),
    name: text().notNull(),
    role: text().notNull(),
    attendance: attendanceEnum(),
    notes: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.minutesId, table.place] })]
)

export type MinutesAttendee = typeof minutesAttendees.$inferSelect

// The decisions, parked topics and tasks of a meeting, each by its ID, such as ACT-01.
export const minutesItems = pgTable(
  "meeting_minutes_items",
  {
    minutesId: uuid("minutes_id")
      .notNull()
      .references(() => meetingMinutes.id, { onDelete: "cascade" }),
    id: text().notNull(),
    kind: minutesItemKindEnum().notNull(),
    place: integer().notNull(),
    // The task, the parked topic or the decision, and why, of the last two.
    statement: text().notNull(),
    reason: text().notNull(),
    // What it links to (lib/minutes/record-link.ts), and its name when picked.
    link: text(),
    linkName: text("link_name"),
    personId: uuid("person_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    date: date({ mode: "string" }),
    priority: itemPriorityEnum(),
    status: itemStatusEnum(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    // Unknown for one resolved before this was kept.
    resolvedBy: uuid("resolved_by").references(() => people.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    primaryKey({ columns: [table.minutesId, table.id] }),
    // A person's open tasks, across every project.
    index("meeting_minutes_items_person_idx").on(table.personId, table.status),
    check(
      "meeting_minutes_items_resolved",
      sql`(${table.status} IS NOT DISTINCT FROM 'Resolved') = (${table.resolvedAt} IS NOT NULL)`
    ),
    check(
      "meeting_minutes_items_resolved_by",
      sql`${table.resolvedBy} IS NULL OR ${table.resolvedAt} IS NOT NULL`
    ),
  ]
)

export type MinutesItem = typeof minutesItems.$inferSelect

// What was put right after minutes were final. The database refuses to change or delete
// one, and the text of the minutes stays.
export const minutesCorrections = pgTable(
  "meeting_minutes_corrections",
  {
    id: uuid().primaryKey().defaultRandom(),
    minutesId: uuid("minutes_id")
      .notNull()
      .references(() => meetingMinutes.id, { onDelete: "restrict" }),
    text: text().notNull(),
    writtenBy: uuid("written_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    // With the roles they had then.
    writtenByName: text("written_by_name").notNull(),
    writtenAt: timestamp("written_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("meeting_minutes_corrections_idx").on(
      table.minutesId,
      table.writtenAt
    ),
    check(
      "meeting_minutes_corrections_text",
      sql`char_length(${table.text}) BETWEEN 1 AND 2000`
    ),
  ]
)

export type MinutesCorrection = typeof minutesCorrections.$inferSelect
