import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import {
  academicLevels,
  calendarStatuses,
  invitationKinds,
  invitationStatuses,
  projectOutputs,
} from "../project-lists"
import { roleEnum } from "./lists"
import { supervisorGroups, teamKindEnum } from "./supervisors"
import { workspaces } from "./workspaces"

export const academicLevelEnum = pgEnum("academic_level", academicLevels)

export const projectOutputEnum = pgEnum("project_output", projectOutputs)

export const calendarStatusEnum = pgEnum("calendar_status", calendarStatuses)

export const invitationKindEnum = pgEnum(
  "project_invitation_kind",
  invitationKinds
)

export const invitationStatusEnum = pgEnum(
  "project_invitation_status",
  invitationStatuses
)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// What the project form asks, and the workspace the project counts in. The
// title, the project ID, the stored route and the status are in the shared
// `projects`.
export const projectDetails = pgTable(
  "project_details",
  {
    projectId: uuid("project_id")
      .primaryKey()
      .references(() => projects.id, { onDelete: "restrict" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    problemStatement: text("problem_statement").notNull(),
    academicLevel: academicLevelEnum("academic_level").notNull(),
    defenceDate: date("defence_date", { mode: "string" }).notNull(),
    durationWeeks: integer("duration_weeks").notNull(),
    output: projectOutputEnum().notNull(),
    // Empty when the output is research itself, which is not asked this.
    researchFirst: boolean("research_first"),
    teamKind: teamKindEnum("team_kind").notNull(),
    // The department or association: one Academy lists, or a typed name.
    groupId: uuid("group_id").references(() => supervisorGroups.id, {
      onDelete: "restrict",
    }),
    groupName: text("group_name"),
    // Goes up with every save, so two people never save over each other.
    revision: integer().notNull().default(1),
    // When all four parts were ready. A change of route empties it.
    readyAt: timeColumn("ready_at"),
    // The first time ever. Never emptied: from then on the supervisor is fixed.
    firstReadyAt: timeColumn("first_ready_at"),
    // The first submission of a phase sets it (submitPhase), and nothing empties
    // it. From then on the form and the route cannot change.
    firstPhaseSubmittedAt: timeColumn("first_phase_submitted_at"),
    // When the thesis lost its watermark (unlockCleanCopy). Only taking a settled closing
    // fee back empties it (lockCleanCopy).
    cleanCopyUnlockedAt: timeColumn("clean_copy_unlocked_at"),
  },
  (table) => [
    check(
      "project_details_problem_length",
      sql`char_length(${table.problemStatement}) BETWEEN 30 AND 2000`
    ),
    check(
      "project_details_duration",
      sql`${table.durationWeeks} BETWEEN 8 AND 32`
    ),
    check(
      "project_details_research_first",
      sql`(${table.output} = 'research') = (${table.researchFirst} IS NULL)`
    ),
    check(
      "project_details_group",
      sql`CASE WHEN ${table.teamKind} = 'independent'
        THEN ${table.groupId} IS NULL AND ${table.groupName} IS NULL
        ELSE (${table.groupId} IS NULL) <> (${table.groupName} IS NULL) END`
    ),
    check(
      "project_details_group_name_length",
      sql`${table.groupName} IS NULL OR char_length(${table.groupName}) BETWEEN 1 AND 120`
    ),
    check(
      "project_details_ready",
      sql`${table.readyAt} IS NULL OR ${table.firstReadyAt} IS NOT NULL`
    ),
    index("project_details_workspace_id_idx").on(table.workspaceId),
  ]
)

export type ProjectDetails = typeof projectDetails.$inferSelect

// A project's target dates, as the leader proposed them and the supervisor
// agreed. The old ones are kept as replaced.
export const projectCalendars = pgTable(
  "project_calendars",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    status: calendarStatusEnum().notNull().default("draft"),
    // Empty only while it is a draft.
    startDate: date("start_date", { mode: "string" }),
    // Goes up with every change, so nobody agrees dates they have not seen.
    revision: integer().notNull().default(1),
    createdBy: personColumn("created_by").notNull(),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
    proposedBy: personColumn("proposed_by"),
    proposedAt: timeColumn("proposed_at"),
    // Who agreed it or sent it back.
    answeredBy: personColumn("answered_by"),
    answeredAt: timeColumn("answered_at"),
    // Why it was sent back.
    reason: text(),
  },
  (table) => [
    check("project_calendars_not_system", notSystemPerson(table.createdBy)),
    check(
      "project_calendars_reason",
      sql`CASE WHEN ${table.status} = 'sent_back'
        THEN ${table.reason} IS NOT NULL AND char_length(${table.reason}) BETWEEN 1 AND 500
        ELSE true END`
    ),
    check(
      "project_calendars_proposed",
      sql`${table.status} NOT IN ('proposed', 'sent_back', 'agreed') OR (${table.startDate} IS NOT NULL AND ${table.proposedBy} IS NOT NULL AND ${table.proposedAt} IS NOT NULL)`
    ),
    check(
      "project_calendars_answered",
      sql`${table.status} NOT IN ('sent_back', 'agreed') OR (${table.answeredBy} IS NOT NULL AND ${table.answeredAt} IS NOT NULL)`
    ),
    uniqueIndex("project_calendars_open_unique")
      .on(table.projectId)
      .where(sql`${table.status} IN ('draft', 'proposed', 'sent_back')`),
    uniqueIndex("project_calendars_agreed_unique")
      .on(table.projectId)
      .where(sql`${table.status} = 'agreed'`),
    index("project_calendars_project_id_idx").on(table.projectId),
  ]
)

export type ProjectCalendar = typeof projectCalendars.$inferSelect

// The target date of one phase, by the phase's number: 3 for P3.
export const projectCalendarDates = pgTable(
  "project_calendar_dates",
  {
    calendarId: uuid("calendar_id")
      .notNull()
      .references(() => projectCalendars.id, { onDelete: "restrict" }),
    phase: integer().notNull(),
    // Empty while a draft has none yet.
    targetDate: date("target_date", { mode: "string" }),
  },
  (table) => [
    primaryKey({ columns: [table.calendarId, table.phase] }),
    check("project_calendar_dates_phase", sql`${table.phase} BETWEEN 1 AND 8`),
  ]
)

// One email address asked to join one project. There is no secret link: whoever
// signs in with that email, confirmed, sees it. It has no end date.
export const projectInvitations = pgTable(
  "project_invitations",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    name: text().notNull(),
    email: text().notNull(),
    kind: invitationKindEnum().notNull(),
    // Only for a student: the roles they get.
    roles: roleEnum().array().notNull().default([]),
    // Only for a supervisor.
    title: text(),
    status: invitationStatusEnum().notNull().default("pending"),
    invitedBy: personColumn("invited_by").notNull(),
    invitedAt: timeColumn("invited_at").notNull().defaultNow(),
    // The last time its email went out, and who sent it: once a day for each
    // invitation, and at most 20 a day for each person.
    lastSentBy: personColumn("last_sent_by").notNull(),
    lastSentAt: timeColumn("last_sent_at").notNull().defaultNow(),
    // Who accepted, declined or withdrew it.
    answeredBy: personColumn("answered_by"),
    answeredAt: timeColumn("answered_at"),
  },
  (table) => [
    check(
      "project_invitations_name_length",
      sql`char_length(${table.name}) BETWEEN 3 AND 100`
    ),
    check(
      "project_invitations_email_lower_case",
      sql`${table.email} = lower(${table.email})`
    ),
    check(
      "project_invitations_roles",
      sql`(${table.kind} = 'student') = (cardinality(${table.roles}) > 0)`
    ),
    check(
      "project_invitations_title",
      // As text, since the migration that added co_supervisor cannot use it yet.
      sql`CASE WHEN ${table.kind}::text IN ('supervisor', 'co_supervisor')
        THEN ${table.title} IS NOT NULL AND char_length(${table.title}) BETWEEN 1 AND 120
        ELSE ${table.title} IS NULL END`
    ),
    check(
      "project_invitations_answered",
      sql`(${table.status} = 'pending') = (${table.answeredAt} IS NULL)
        AND (${table.answeredBy} IS NULL) = (${table.answeredAt} IS NULL)`
    ),
    uniqueIndex("project_invitations_pending_unique")
      .on(table.projectId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index("project_invitations_email_idx").on(table.email, table.status),
    index("project_invitations_project_id_idx").on(table.projectId),
    index("project_invitations_last_sent_idx").on(
      table.lastSentBy,
      table.lastSentAt
    ),
  ]
)

export type ProjectInvitation = typeof projectInvitations.$inferSelect
