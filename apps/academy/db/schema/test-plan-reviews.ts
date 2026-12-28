import { people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { planDecisions } from "../test-plan-lists"
import { workbookEnum } from "./phases"

export const planDecisionEnum = pgEnum("test_plan_decision", planDecisions)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// Each time a team asked its supervisor to approve its test plan, and what they decided.
// A request for changes to an approved plan is a row of its own. Where the plan stands is
// worked out from these and its content (lib/test-plan.ts).
export const testPlanReviews = pgTable(
  "test_plan_reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    // The phase the plan is in.
    workbook: workbookEnum().notNull(),
    // Counted for each plan, so the order never hangs on a clock.
    number: integer().notNull(),
    // What the plan said (server/test-plan/plan-content.ts).
    contentHash: text("content_hash").notNull(),
    askedBy: personColumn("asked_by").notNull(),
    askedAt: timeColumn("asked_at").notNull(),
    decision: planDecisionEnum(),
    // What to change, on a request for changes.
    comment: text(),
    decidedBy: personColumn("decided_by"),
    decidedAt: timeColumn("decided_at"),
    // When an edit took a request back that nobody had decided, or another request or
    // decision took its place.
    replacedAt: timeColumn("replaced_at"),
  },
  (table) => [
    check(
      "test_plan_reviews_decided",
      sql`(${table.decision} IS NULL) = (${table.decidedAt} IS NULL)
        AND (${table.decidedBy} IS NULL) = (${table.decidedAt} IS NULL)`
    ),
    // Nobody decides on their own request.
    check(
      "test_plan_reviews_not_own",
      sql`${table.decidedBy} IS NULL OR ${table.decidedBy} <> ${table.askedBy}`
    ),
    check(
      "test_plan_reviews_comment",
      sql`CASE WHEN ${table.decision} = 'changes'
        THEN ${table.comment} IS NOT NULL AND char_length(${table.comment}) BETWEEN 1 AND 2000
        ELSE ${table.comment} IS NULL END`
    ),
    check(
      "test_plan_reviews_replaced",
      sql`${table.replacedAt} IS NULL OR ${table.decision} IS NULL`
    ),
    uniqueIndex("test_plan_reviews_number_unique").on(
      table.projectId,
      table.workbook,
      table.number
    ),
    // At most one request waits.
    uniqueIndex("test_plan_reviews_waiting_unique")
      .on(table.projectId, table.workbook)
      .where(sql`${table.decision} IS NULL AND ${table.replacedAt} IS NULL`),
  ]
)

export type TestPlanReview = typeof testPlanReviews.$inferSelect
