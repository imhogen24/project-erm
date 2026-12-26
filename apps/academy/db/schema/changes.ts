import {
  notSystemPerson,
  people,
  toolRecords,
  type JsonObject,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { phaseChangeStatuses, type MarkedChange } from "../project-lists"
import { projectPhases, workbookEnum } from "./phases"
import { phaseSubmissions } from "./reviews"

export const phaseChangeStatusEnum = pgEnum(
  "phase_change_status",
  phaseChangeStatuses
)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// The approved work of a phase, kept as it was when a change to it was approved.
// The signatures, the check results and the limits are with its submission. A
// database rule refuses any UPDATE or DELETE, on this table and the next.
export const phaseVersions = pgTable(
  "phase_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    // 1 for the first approval.
    number: integer().notNull(),
    // The submission that was approved as this version.
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => phaseSubmissions.id, { onDelete: "restrict" }),
    keptAt: timeColumn("kept_at").notNull(),
  },
  (table) => [
    foreignKey({
      name: "phase_versions_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check("phase_versions_number", sql`${table.number} >= 1`),
    uniqueIndex("phase_versions_number_unique").on(
      table.projectId,
      table.workbook,
      table.number
    ),
  ]
)

export type PhaseVersion = typeof phaseVersions.$inferSelect

// One record of a kept version, as it was locked.
export const phaseVersionRecords = pgTable(
  "phase_version_records",
  {
    versionId: uuid("version_id")
      .notNull()
      .references(() => phaseVersions.id, { onDelete: "restrict" }),
    toolId: text("tool_id").notNull(),
    // The record it is a copy of, which goes on changing.
    recordId: uuid("record_id")
      .notNull()
      .references(() => toolRecords.id, { onDelete: "restrict" }),
    payload: jsonb().$type<JsonObject>().notNull(),
    submittedBy: personColumn("submitted_by").notNull(),
    submittedAt: timeColumn("submitted_at").notNull(),
    approvedBy: personColumn("approved_by").notNull(),
    approvedAt: timeColumn("approved_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.versionId, table.toolId] })]
)

// Each time someone asked to change an approved phase, what was decided and how
// it ended.
export const phaseChangeRequests = pgTable(
  "phase_change_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    // What needs to change, and why.
    reason: text().notNull(),
    // The IDs of the screens to change. They only tell the supervisor what to
    // expect: the whole phase opens.
    screens: text().array().notNull(),
    // The IDs it affects, such as DS-014, as they were typed.
    affectedIds: text("affected_ids"),
    requestedBy: personColumn("requested_by").notNull(),
    requestedAt: timeColumn("requested_at").notNull(),
    status: phaseChangeStatusEnum().notNull().default("requested"),
    // Who approved, rejected or withdrew it.
    decidedBy: personColumn("decided_by"),
    decidedAt: timeColumn("decided_at"),
    rejectionReason: text("rejection_reason"),
    // Withdrawn by closing the project, and not by a student.
    endedByClosing: boolean("ended_by_closing").notNull().default(false),
    // The kept version an approved change replaces.
    replacesVersionId: uuid("replaces_version_id").references(
      () => phaseVersions.id,
      { onDelete: "restrict" }
    ),
    // The version the phase was approved as again, and when.
    appliedVersion: integer("applied_version"),
    appliedAt: timeColumn("applied_at"),
    // Who put the replaced version back instead, when and why.
    putBackBy: personColumn("put_back_by"),
    putBackAt: timeColumn("put_back_at"),
    putBackReason: text("put_back_reason"),
  },
  (table) => [
    foreignKey({
      name: "phase_change_requests_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check(
      "phase_change_requests_not_system",
      notSystemPerson(table.requestedBy)
    ),
    check(
      "phase_change_requests_reason_length",
      sql`char_length(${table.reason}) BETWEEN 1 AND 2000`
    ),
    check(
      "phase_change_requests_screens",
      sql`cardinality(${table.screens}) >= 1`
    ),
    check(
      "phase_change_requests_affected_ids_length",
      sql`${table.affectedIds} IS NULL OR char_length(${table.affectedIds}) BETWEEN 1 AND 200`
    ),
    check(
      "phase_change_requests_decided",
      sql`(${table.status} = 'requested') = (${table.decidedAt} IS NULL)
        AND (${table.decidedBy} IS NULL) = (${table.decidedAt} IS NULL)`
    ),
    check(
      "phase_change_requests_rejection",
      sql`CASE WHEN ${table.status} = 'rejected'
        THEN ${table.rejectionReason} IS NOT NULL AND char_length(${table.rejectionReason}) BETWEEN 1 AND 500
        ELSE ${table.rejectionReason} IS NULL END`
    ),
    check(
      "phase_change_requests_replaces",
      sql`(${table.status} IN ('requested', 'rejected', 'withdrawn')) = (${table.replacesVersionId} IS NULL)`
    ),
    check(
      "phase_change_requests_applied",
      sql`(${table.status} = 'applied') = (${table.appliedAt} IS NOT NULL)
        AND (${table.appliedVersion} IS NULL) = (${table.appliedAt} IS NULL)`
    ),
    // `put_back` is the one status not named here: PostgreSQL refuses a new value
    // of a list in the transaction that adds it, and migrations run in one.
    check(
      "phase_change_requests_put_back",
      sql`(${table.status} NOT IN ('requested', 'approved', 'rejected', 'applied', 'withdrawn')) = (${table.putBackAt} IS NOT NULL)
        AND (${table.putBackBy} IS NULL) = (${table.putBackAt} IS NULL)
        AND (${table.putBackReason} IS NULL) = (${table.putBackAt} IS NULL)
        AND (${table.putBackReason} IS NULL OR char_length(${table.putBackReason}) BETWEEN 1 AND 500)`
    ),
    check(
      "phase_change_requests_closing",
      sql`NOT ${table.endedByClosing} OR ${table.status} = 'withdrawn'`
    ),
    // A phase has at most one open request.
    uniqueIndex("phase_change_requests_open_unique")
      .on(table.projectId, table.workbook)
      .where(sql`${table.status} IN ('requested', 'approved')`),
    index("phase_change_requests_phase_idx").on(
      table.projectId,
      table.workbook,
      table.requestedAt
    ),
  ]
)

export type PhaseChangeRequest = typeof phaseChangeRequests.$inferSelect

// A mark on a later phase that used data which an approved change altered. It never
// reopens the phase: the team says what it checked, and the supervisor agrees. Its
// status is worked out from what is here and the state of its phase
// (lib/phase-marks.ts).
export const phaseMarks = pgTable(
  "phase_marks",
  {
    id: uuid().primaryKey().defaultRandom(),
    // The change that made it.
    changeRequestId: uuid("change_request_id")
      .notNull()
      .references(() => phaseChangeRequests.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").notNull(),
    // The marked phase, not the one that changed.
    workbook: workbookEnum().notNull(),
    changes: jsonb().$type<MarkedChange[]>().notNull(),
    markedAt: timeColumn("marked_at").notNull(),
    // What the team checked.
    answer: text(),
    answeredBy: personColumn("answered_by"),
    answeredAt: timeColumn("answered_at"),
    // The supervisor's words when they asked again, until the team answers. It takes
    // the place of the answer.
    comment: text(),
    askedAgainBy: personColumn("asked_again_by"),
    askedAgainAt: timeColumn("asked_again_at"),
    closedBy: personColumn("closed_by"),
    closedAt: timeColumn("closed_at"),
    // The version its phase was approved as, which closed it. Without one, the
    // supervisor agreed with the answer.
    closedVersion: integer("closed_version"),
  },
  (table) => [
    foreignKey({
      name: "phase_marks_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check(
      "phase_marks_changes",
      sql`jsonb_array_length(${table.changes}) >= 1`
    ),
    check(
      "phase_marks_answer",
      sql`(${table.answer} IS NULL) = (${table.answeredAt} IS NULL)
        AND (${table.answeredBy} IS NULL) = (${table.answeredAt} IS NULL)
        AND (${table.answer} IS NULL OR char_length(${table.answer}) BETWEEN 1 AND 1000)`
    ),
    check(
      "phase_marks_comment",
      sql`(${table.comment} IS NULL) = (${table.askedAgainAt} IS NULL)
        AND (${table.askedAgainBy} IS NULL) = (${table.askedAgainAt} IS NULL)
        AND (${table.comment} IS NULL OR char_length(${table.comment}) BETWEEN 1 AND 1000)
        AND (${table.comment} IS NULL OR ${table.answer} IS NULL)`
    ),
    check(
      "phase_marks_closed",
      sql`(${table.closedBy} IS NULL) = (${table.closedAt} IS NULL)
        AND (${table.closedVersion} IS NULL OR ${table.closedAt} IS NOT NULL)
        AND (${table.closedAt} IS NULL OR ${table.closedVersion} IS NOT NULL OR ${table.answer} IS NOT NULL)`
    ),
    // One change marks a phase once.
    uniqueIndex("phase_marks_change_unique").on(
      table.changeRequestId,
      table.workbook
    ),
    index("phase_marks_phase_idx").on(table.projectId, table.workbook),
  ]
)

export type PhaseMark = typeof phaseMarks.$inferSelect
