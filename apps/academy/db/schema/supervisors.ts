import {
  notSystemPerson,
  people,
  projects,
  type JsonValue,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"

import {
  contactPositions,
  imhogenReasons,
  replacementAskers,
  replacementEndings,
  replacementReasons,
  replacementStatuses,
  requestDeciders,
  supervisorActions,
  supervisorGroupKinds,
  supervisorRequestStatuses,
  teamKinds,
} from "../supervisor-lists"
import { departmentEnum } from "./person-profiles"

export const supervisorGroupKindEnum = pgEnum(
  "supervisor_group_kind",
  supervisorGroupKinds
)

export const contactPositionEnum = pgEnum("contact_position", contactPositions)

export const teamKindEnum = pgEnum("team_kind", teamKinds)

export const requestDeciderEnum = pgEnum("request_decider", requestDeciders)

export const imhogenReasonEnum = pgEnum("imhogen_reason", imhogenReasons)

export const supervisorRequestStatusEnum = pgEnum(
  "supervisor_request_status",
  supervisorRequestStatuses
)

export const supervisorActionEnum = pgEnum(
  "supervisor_action",
  supervisorActions
)

export const replacementReasonEnum = pgEnum(
  "replacement_reason",
  replacementReasons
)

export const replacementStatusEnum = pgEnum(
  "replacement_status",
  replacementStatuses
)

export const replacementAskerEnum = pgEnum(
  "replacement_asker",
  replacementAskers
)

export const replacementEndingEnum = pgEnum(
  "replacement_ending",
  replacementEndings
)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

const nameLength = (column: AnyPgColumn) =>
  sql`char_length(${column}) BETWEEN 3 AND 100`

const lowerCase = (column: AnyPgColumn) => sql`${column} = lower(${column})`

// The one stored form of a phone number, as in person_profiles.
const phoneForm = (column: AnyPgColumn) =>
  sql`${column} ~ '^\\+[1-9][0-9]{1,14}$'`

const bothOrNeither = (one: AnyPgColumn, other: AnyPgColumn) =>
  sql`(${one} IS NULL) = (${other} IS NULL)`

// One university department or one student association: it has contacts, who
// confirm supervisors, and a list of the supervisors it already knows.
export const supervisorGroups = pgTable(
  "supervisor_groups",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: supervisorGroupKindEnum().notNull(),
    // These three are only for a department.
    university: text(),
    department: departmentEnum(),
    emailDomains: text("email_domains").array().notNull().default([]),
    // Only for an association.
    name: text(),
    createdBy: personColumn("created_by").notNull(),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Each part tests for null first: a check that comes out null passes.
    check(
      "supervisor_groups_fields",
      sql`CASE ${table.kind}
        WHEN 'department' THEN ${table.university} IS NOT NULL AND char_length(${table.university}) BETWEEN 1 AND 120
          AND ${table.department} IS NOT NULL AND cardinality(${table.emailDomains}) > 0 AND ${table.name} IS NULL
        ELSE ${table.name} IS NOT NULL AND char_length(${table.name}) BETWEEN 1 AND 120
          AND ${table.university} IS NULL AND ${table.department} IS NULL AND cardinality(${table.emailDomains}) = 0
      END`
    ),
    check(
      "supervisor_groups_domains_lower_case",
      sql`array_to_string(${table.emailDomains}, ',', '') = lower(array_to_string(${table.emailDomains}, ',', ''))`
    ),
    uniqueIndex("supervisor_groups_department_unique")
      .on(sql`lower(${table.university})`, table.department)
      .where(sql`${table.kind} = 'department'`),
    uniqueIndex("supervisor_groups_name_unique")
      .on(sql`lower(${table.name})`)
      .where(sql`${table.kind} = 'association'`),
  ]
)

// Who confirms a group's supervisors. A contact is known by email: whoever is
// signed in with it, confirmed, is the contact. A contact is never deleted, only
// marked removed; adding them again makes a new row.
export const supervisorContacts = pgTable(
  "supervisor_contacts",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => supervisorGroups.id, { onDelete: "restrict" }),
    name: text().notNull(),
    email: text().notNull(),
    position: contactPositionEnum().notNull(),
    // How IMHOGEN checked that they are who they say.
    howChecked: text("how_checked").notNull(),
    addedBy: personColumn("added_by").notNull(),
    addedAt: timeColumn("added_at").notNull().defaultNow(),
    removedBy: personColumn("removed_by"),
    removedAt: timeColumn("removed_at"),
  },
  (table) => [
    check("supervisor_contacts_name_length", nameLength(table.name)),
    check("supervisor_contacts_email_lower_case", lowerCase(table.email)),
    check(
      "supervisor_contacts_how_checked_length",
      sql`char_length(${table.howChecked}) BETWEEN 1 AND 300`
    ),
    check(
      "supervisor_contacts_removed",
      bothOrNeither(table.removedBy, table.removedAt)
    ),
    uniqueIndex("supervisor_contacts_email_unique")
      .on(table.groupId, table.email)
      .where(sql`${table.removedAt} IS NULL`),
    index("supervisor_contacts_email_idx").on(table.email),
  ]
)

// The lecturers and outside experts a group already knows. Never deleted, as
// for a contact.
export const supervisorListPeople = pgTable(
  "supervisor_list_people",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => supervisorGroups.id, { onDelete: "restrict" }),
    name: text().notNull(),
    email: text().notNull(),
    phone: text(),
    title: text().notNull(),
    addedBy: personColumn("added_by").notNull(),
    addedAt: timeColumn("added_at").notNull().defaultNow(),
    removedBy: personColumn("removed_by"),
    removedAt: timeColumn("removed_at"),
  },
  (table) => [
    check("supervisor_list_people_name_length", nameLength(table.name)),
    check("supervisor_list_people_email_lower_case", lowerCase(table.email)),
    check("supervisor_list_people_phone_form", phoneForm(table.phone)),
    check(
      "supervisor_list_people_title_length",
      sql`char_length(${table.title}) BETWEEN 1 AND 120`
    ),
    check(
      "supervisor_list_people_removed",
      bothOrNeither(table.removedBy, table.removedAt)
    ),
    uniqueIndex("supervisor_list_people_email_unique")
      .on(table.groupId, table.email)
      .where(sql`${table.removedAt} IS NULL`),
  ]
)

// A team asking for one supervisor. Who waits for whom, and who may decide, is
// in server/supervisors/. `waits_for` stays as it was once decided, and is empty
// for a request confirmed at the moment it was asked.
export const supervisorRequests = pgTable(
  "supervisor_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    teamKind: teamKindEnum("team_kind").notNull(),
    groupId: uuid("group_id").references(() => supervisorGroups.id, {
      onDelete: "restrict",
    }),
    supervisorName: text("supervisor_name").notNull(),
    supervisorEmail: text("supervisor_email").notNull(),
    supervisorPhone: text("supervisor_phone"),
    askedBy: personColumn("asked_by").notNull(),
    askedAt: timeColumn("asked_at").notNull().defaultNow(),
    waitsFor: requestDeciderEnum("waits_for"),
    imhogenReason: imhogenReasonEnum("imhogen_reason"),
    movedAt: timeColumn("moved_at"),
    remindersSent: integer("reminders_sent").notNull().default(0),
    status: supervisorRequestStatusEnum().notNull().default("waiting"),
    decidedBy: personColumn("decided_by"),
    decidedAt: timeColumn("decided_at"),
    reason: text(),
    // The earlier request, of the project a linked one comes from, whose
    // confirmation it keeps. Nobody confirms the same supervisor again.
    keepsRequestId: uuid("keeps_request_id").references(
      (): AnyPgColumn => supervisorRequests.id,
      { onDelete: "restrict" }
    ),
  },
  (table) => [
    check("supervisor_requests_name_length", nameLength(table.supervisorName)),
    check(
      "supervisor_requests_email_lower_case",
      lowerCase(table.supervisorEmail)
    ),
    check("supervisor_requests_phone_form", phoneForm(table.supervisorPhone)),
    check("supervisor_requests_not_system", notSystemPerson(table.askedBy)),
    check(
      "supervisor_requests_independent_no_group",
      sql`${table.teamKind} <> 'independent' OR ${table.groupId} IS NULL`
    ),
    check(
      "supervisor_requests_waiting",
      sql`${table.status} <> 'waiting' OR (${table.waitsFor} IS NOT NULL AND ${table.decidedBy} IS NULL)`
    ),
    check(
      "supervisor_requests_with_imhogen",
      sql`(${table.waitsFor} IS NOT DISTINCT FROM 'imhogen') = (${table.imhogenReason} IS NOT NULL)
        AND (${table.imhogenReason} IS NULL) = (${table.movedAt} IS NULL)`
    ),
    check(
      "supervisor_requests_decided",
      sql`${table.status} NOT IN ('confirmed', 'refused') OR ${table.decidedBy} IS NOT NULL`
    ),
    check(
      "supervisor_requests_decided_at",
      bothOrNeither(table.decidedBy, table.decidedAt)
    ),
    check(
      "supervisor_requests_reason",
      sql`CASE WHEN ${table.status} = 'refused'
        THEN ${table.reason} IS NOT NULL AND char_length(${table.reason}) BETWEEN 1 AND 500
        ELSE ${table.reason} IS NULL END`
    ),
    check(
      "supervisor_requests_reminders_sent",
      sql`${table.remindersSent} >= 0`
    ),
    check(
      "supervisor_requests_keeps",
      sql`${table.keepsRequestId} IS NULL OR (${table.status} <> 'waiting' AND ${table.keepsRequestId} <> ${table.id})`
    ),
    // A project has at most one supervisor asked for or confirmed.
    uniqueIndex("supervisor_requests_open_unique")
      .on(table.projectId)
      .where(sql`${table.status} IN ('waiting', 'confirmed')`),
    index("supervisor_requests_group_id_idx").on(table.groupId, table.status),
    index("supervisor_requests_project_id_idx").on(table.projectId),
  ]
)

export type SupervisorRequest = typeof supervisorRequests.$inferSelect

// One time a project's supervisor is replaced, from when it is asked for or opened
// until somebody accepted. It may have had several chosen people:
// `new_request_id` is the last of them. How it moves is in
// server/supervisors/replacements.ts.
export const supervisorReplacements = pgTable(
  "supervisor_replacements",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    reason: replacementReasonEnum().notNull(),
    // What happened. What the team wrote the supervisor never sees, and what
    // anyone else wrote the team never sees. Empty when the app opened it, or when
    // a supervisor who asked to stop said nothing.
    details: text(),
    // Empty when nobody asked for it.
    askedBy: replacementAskerEnum("asked_by"),
    // Who the students think could take over. It gives no right.
    suggestedName: text("suggested_name"),
    suggestedEmail: text("suggested_email"),
    // Whom it waits for and since when. Each wait sets them (startWait).
    waitsFor: requestDeciderEnum("waits_for"),
    imhogenReason: imhogenReasonEnum("imhogen_reason"),
    waitingSince: timeColumn("waiting_since"),
    // In the present wait.
    remindersSent: integer("reminders_sent").notNull().default(0),
    // The last chosen person did not answer in time, so somebody else may be
    // chosen. Their invitation is still open.
    isUnanswered: boolean("is_unanswered").notNull().default(false),
    // Who asked, or replaced the supervisor themselves. The System when the
    // student rule refused the supervisor.
    openedBy: personColumn("opened_by").notNull(),
    openedAt: timeColumn("opened_at").notNull(),
    oldRequestId: uuid("old_request_id")
      .notNull()
      .references(() => supervisorRequests.id, { onDelete: "restrict" }),
    newRequestId: uuid("new_request_id").references(
      () => supervisorRequests.id,
      { onDelete: "restrict" }
    ),
    status: replacementStatusEnum().notNull().default("choosing"),
    endedAt: timeColumn("ended_at"),
    endedBy: personColumn("ended_by"),
    ending: replacementEndingEnum(),
    // Sent to the team.
    refusalReason: text("refusal_reason"),
  },
  (table) => [
    check(
      "supervisor_replacements_details",
      sql`CASE WHEN ${table.details} IS NULL
        THEN ${table.reason} = 'cannot_supervise' OR ${table.askedBy} IS NOT DISTINCT FROM 'supervisor'
        ELSE char_length(${table.details}) BETWEEN 1 AND 500 END`
    ),
    check(
      "supervisor_replacements_chosen",
      sql`${table.status} NOT IN ('invited', 'done') OR ${table.newRequestId} IS NOT NULL`
    ),
    check(
      "supervisor_replacements_ended",
      sql`(${table.status} IN ('done', 'ended')) = (${table.endedAt} IS NOT NULL)`
    ),
    check(
      "supervisor_replacements_suggested",
      sql`CASE WHEN ${table.suggestedName} IS NULL THEN ${table.suggestedEmail} IS NULL
        ELSE ${table.suggestedEmail} IS NOT NULL AND ${nameLength(table.suggestedName)}
          AND ${lowerCase(table.suggestedEmail)} END`
    ),
    check(
      "supervisor_replacements_waits",
      sql`${table.status} NOT IN ('choosing', 'invited')
        OR (${table.waitsFor} IS NOT NULL AND ${table.waitingSince} IS NOT NULL)`
    ),
    check(
      "supervisor_replacements_reminders_sent",
      sql`${table.remindersSent} >= 0`
    ),
    check(
      "supervisor_replacements_unanswered",
      sql`NOT ${table.isUnanswered}
        OR (${table.newRequestId} IS NOT NULL AND ${table.status} IN ('choosing', 'ended'))`
    ),
    check(
      "supervisor_replacements_with_imhogen",
      sql`(${table.waitsFor} IS NOT DISTINCT FROM 'imhogen') = (${table.imhogenReason} IS NOT NULL)`
    ),
    check(
      "supervisor_replacements_ending",
      sql`(${table.status} = 'ended') = (${table.ending} IS NOT NULL)`
    ),
    check(
      "supervisor_replacements_refusal_reason",
      sql`CASE WHEN ${table.ending} IS NOT DISTINCT FROM 'refused'
        THEN ${table.refusalReason} IS NOT NULL AND char_length(${table.refusalReason}) BETWEEN 1 AND 500
        ELSE ${table.refusalReason} IS NULL END`
    ),
    uniqueIndex("supervisor_replacements_open_unique")
      .on(table.projectId)
      .where(sql`${table.status} IN ('choosing', 'invited')`),
    index("supervisor_replacements_project_id_idx").on(table.projectId),
  ]
)

export type SupervisorReplacement = typeof supervisorReplacements.$inferSelect

// One line per change to a group, a contact, a list or a request, and one when
// an account is changed from student to lecturer, which has no group and no
// request. A database rule refuses any UPDATE or DELETE on it. `person_id` is
// the person a line is about, when they have an account.
export const supervisorLog = pgTable(
  "supervisor_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    groupId: uuid("group_id").references(() => supervisorGroups.id, {
      onDelete: "restrict",
    }),
    requestId: uuid("request_id").references(() => supervisorRequests.id, {
      onDelete: "restrict",
    }),
    actorId: personColumn("actor_id").notNull(),
    action: supervisorActionEnum().notNull(),
    personId: personColumn("person_id"),
    reason: text(),
    oldValue: jsonb("old_value").$type<JsonValue>(),
    newValue: jsonb("new_value").$type<JsonValue>(),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("supervisor_log_group_id_idx").on(table.groupId),
    index("supervisor_log_request_id_idx").on(table.requestId),
  ]
)
