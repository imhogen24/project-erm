import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  doublePrecision,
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

import {
  phaseResults,
  reviewDecisions,
  usedUpThings,
  type CheckResult,
  type FailedTest,
  type LimitValues,
  type ResultFound,
} from "../project-lists"
import { roleEnum } from "./lists"
import { meetingMinutes } from "./minutes"
import { projectPhases, workbookEnum } from "./phases"
import { supervisorRequests } from "./supervisors"

export const reviewDecisionEnum = pgEnum("review_decision", reviewDecisions)

export const phaseResultEnum = pgEnum("phase_result", phaseResults)

export const usedUpEnum = pgEnum("used_up", usedUpThings)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// Each time a team submitted a phase, and what the supervisor decided. One with
// no decision is in review.
export const phaseSubmissions = pgTable(
  "phase_submissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    submittedBy: personColumn("submitted_by").notNull(),
    submittedAt: timeColumn("submitted_at").notNull(),
    decision: reviewDecisionEnum(),
    // What needs changing.
    comment: text(),
    // The number of the version that was put back while it was in review.
    putBackVersion: integer("put_back_version"),
    decidedBy: personColumn("decided_by"),
    decidedAt: timeColumn("decided_at"),
    // As they came out when it was submitted, and once it is approved, what the
    // approval was based on. They never follow a limit changed later.
    checkResults: jsonb("check_results").$type<CheckResult[]>().notNull(),
    limitValues: jsonb("limit_values").$type<LimitValues>().notNull(),
    // The bad result it was approved with, whichever way, and what said so.
    result: phaseResultEnum(),
    resultFound: jsonb("result_found").$type<ResultFound>(),
    // Whether the approval opened only the thesis, what had run out, and the
    // supervisor's reason.
    isThesisOnly: boolean("is_thesis_only").notNull().default(false),
    usedUp: usedUpEnum("used_up").array(),
    thesisOnlyReason: text("thesis_only_reason"),
    // Whether the team asked for a thesis-only pass because tests still fail, and
    // those tests with their texts: as they were when it was submitted, and once the
    // pass is given, what it was based on.
    asksThesisOnly: boolean("asks_thesis_only").notNull().default(false),
    failedTests: jsonb("failed_tests").$type<FailedTest[]>(),
    // Whether the workspace required finished review minutes when this phase was
    // approved, and which minutes the approval was based on.
    reviewMinutesRequired: boolean("review_minutes_required")
      .notNull()
      .default(false),
    reviewMinutesId: uuid("review_minutes_id").references(
      () => meetingMinutes.id,
      { onDelete: "restrict" }
    ),
  },
  (table) => [
    foreignKey({
      name: "phase_submissions_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check("phase_submissions_not_system", notSystemPerson(table.submittedBy)),
    check(
      "phase_submissions_decided",
      sql`(${table.decision} IS NULL) = (${table.decidedAt} IS NULL)
        AND (${table.decidedBy} IS NULL) = (${table.decidedAt} IS NULL)`
    ),
    check(
      "phase_submissions_comment",
      sql`CASE WHEN ${table.decision} = 'sent_back'
        THEN ${table.comment} IS NOT NULL AND char_length(${table.comment}) BETWEEN 1 AND 2000
        ELSE ${table.comment} IS NULL END`
    ),
    // `put_back` is not named: PostgreSQL refuses a new value of a list in the
    // transaction that adds it, and migrations run in one.
    check(
      "phase_submissions_put_back",
      sql`(${table.decision} IS NOT NULL AND ${table.decision} NOT IN ('approved', 'sent_back'))
        = (${table.putBackVersion} IS NOT NULL)`
    ),
    check(
      "phase_submissions_result",
      sql`(${table.result} IS NULL) = (${table.resultFound} IS NULL)
        AND (${table.result} IS NULL OR ${table.decision} IS NOT DISTINCT FROM 'approved')`
    ),
    check(
      "phase_submissions_thesis_only",
      sql`CASE WHEN ${table.isThesisOnly}
        THEN ${table.decision} IS NOT DISTINCT FROM 'approved'
          AND ${table.result} IS NOT NULL
          AND ${table.thesisOnlyReason} IS NOT NULL
          AND char_length(${table.thesisOnlyReason}) BETWEEN 1 AND 500
          AND (${table.usedUp} IS NULL OR cardinality(${table.usedUp}) >= 1)
        ELSE ${table.thesisOnlyReason} IS NULL AND ${table.usedUp} IS NULL END`
    ),
    check(
      "phase_submissions_failed_tests",
      sql`CASE WHEN ${table.asksThesisOnly}
        THEN ${table.failedTests} IS NOT NULL AND jsonb_array_length(${table.failedTests}) > 0
        ELSE ${table.failedTests} IS NULL END`
    ),
    check(
      "phase_submissions_review_minutes",
      sql`CASE WHEN ${table.reviewMinutesRequired}
        THEN ${table.decision} IS NOT DISTINCT FROM 'approved'
          AND ${table.reviewMinutesId} IS NOT NULL
        ELSE ${table.reviewMinutesId} IS NULL END`
    ),
    uniqueIndex("phase_submissions_open_unique")
      .on(table.projectId, table.workbook)
      .where(sql`${table.decision} IS NULL`),
    index("phase_submissions_phase_idx").on(
      table.projectId,
      table.workbook,
      table.submittedAt
    ),
  ]
)

export type PhaseSubmission = typeof phaseSubmissions.$inferSelect

// What the hourly job sent about a phase that waits, each only once: the reminders
// to its supervisor, and after 5 working days the line to the students. A phase
// submitted again and a new supervisor have none yet.
export const phaseReminders = pgTable(
  "phase_reminders",
  {
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => phaseSubmissions.id, { onDelete: "restrict" }),
    // The confirmed request of the supervisor it waits for.
    requestId: uuid("request_id")
      .notNull()
      .references(() => supervisorRequests.id, { onDelete: "restrict" }),
    // How many working days it is for, such as 2, not how many had passed.
    afterDays: integer("after_days").notNull(),
    sentAt: timeColumn("sent_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.submissionId, table.requestId, table.afterDays],
    }),
    check("phase_reminders_after_days", sql`${table.afterDays} > 0`),
  ]
)

// A student's signature on a phase, for a role they held. It holds the person,
// so it stays theirs when their roles change.
export const phaseSignatures = pgTable(
  "phase_signatures",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    role: roleEnum().notNull(),
    personId: personColumn("person_id").notNull(),
    signedAt: timeColumn("signed_at").notNull(),
    comment: text(),
    // The work it was given for (versionOf in server/phases/phase-work.ts). It
    // counts only while that is still the work.
    version: text().notNull(),
    // The submission it went with. Empty until then.
    submissionId: uuid("submission_id").references(() => phaseSubmissions.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    foreignKey({
      name: "phase_signatures_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check("phase_signatures_not_system", notSystemPerson(table.personId)),
    check(
      "phase_signatures_comment_length",
      sql`${table.comment} IS NULL OR char_length(${table.comment}) BETWEEN 1 AND 500`
    ),
    uniqueIndex("phase_signatures_current_unique")
      .on(table.projectId, table.workbook, table.role)
      .where(sql`${table.submissionId} IS NULL`),
    uniqueIndex("phase_signatures_submission_unique")
      .on(table.submissionId, table.role)
      .where(sql`${table.submissionId} IS NOT NULL`),
  ]
)

export type PhaseSignature = typeof phaseSignatures.$inferSelect

// What the team answered on a phase's release list, by the row's ID, such as
// REL-01. A row nobody answered is not stored, and is No.
export const phaseReleases = pgTable(
  "phase_releases",
  {
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    item: text().notNull(),
    isChecked: boolean("is_checked").notNull(),
    // Goes up with every change, so a signature given before one no longer
    // counts, also when the answer is changed back.
    revision: integer().notNull().default(1),
    changedBy: personColumn("changed_by").notNull(),
    changedAt: timeColumn("changed_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.workbook, table.item] }),
    foreignKey({
      name: "phase_releases_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
  ]
)

export type PhaseRelease = typeof phaseReleases.$inferSelect

// The limits a supervisor changed, by the key in lib/project-limits.ts. One
// nobody changed is not stored.
export const projectLimits = pgTable(
  "project_limits",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    limit: text().notNull(),
    value: doublePrecision().notNull(),
    changedBy: personColumn("changed_by").notNull(),
    changedAt: timeColumn("changed_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.limit] }),
    check("project_limits_zero_or_more", sql`${table.value} >= 0`),
  ]
)
