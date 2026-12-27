import { people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import {
  chapterDecisions,
  feedbackSources,
  type UsedSource,
} from "../thesis-lists"
import { roleEnum } from "./lists"

export const chapterDecisionEnum = pgEnum("chapter_decision", chapterDecisions)

export const feedbackSourceEnum = pgEnum("feedback_source", feedbackSources)

const projectColumn = () =>
  uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "restrict" })

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// Each time a chapter of the thesis was handed over, and what the supervisor decided. A
// request for revisions of an approved chapter is a row of its own. Where a chapter
// stands is worked out from these and its content (lib/thesis-review.ts).
export const chapterReviews = pgTable(
  "chapter_reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: projectColumn(),
    // The chapter's screen, such as 02G-CH-03.
    toolId: text("tool_id").notNull(),
    // Counted for each chapter, so the order never hangs on a clock.
    number: integer().notNull(),
    // What the chapter held (server/thesis/chapter-content.ts), and what it took from
    // each earlier phase, to say which one changed.
    contentHash: text("content_hash").notNull(),
    sources: jsonb().$type<UsedSource[]>().notNull(),
    handedOverBy: personColumn("handed_over_by").notNull(),
    handedOverAt: timeColumn("handed_over_at").notNull(),
    decision: chapterDecisionEnum(),
    // What to change, on a request for revisions.
    comment: text(),
    decidedBy: personColumn("decided_by"),
    decidedAt: timeColumn("decided_at"),
    // When a later hand-over or decision took the place of one nobody decided.
    replacedAt: timeColumn("replaced_at"),
  },
  (table) => [
    check(
      "chapter_reviews_decided",
      sql`(${table.decision} IS NULL) = (${table.decidedAt} IS NULL)
        AND (${table.decidedBy} IS NULL) = (${table.decidedAt} IS NULL)`
    ),
    check(
      "chapter_reviews_comment",
      sql`CASE WHEN ${table.decision} = 'revisions'
        THEN ${table.comment} IS NOT NULL AND char_length(${table.comment}) BETWEEN 1 AND 2000
        ELSE ${table.comment} IS NULL END`
    ),
    check(
      "chapter_reviews_replaced",
      sql`${table.replacedAt} IS NULL OR ${table.decision} IS NULL`
    ),
    uniqueIndex("chapter_reviews_number_unique").on(
      table.projectId,
      table.toolId,
      table.number
    ),
    // At most one hand-over of a chapter waits.
    uniqueIndex("chapter_reviews_waiting_unique")
      .on(table.projectId, table.toolId)
      .where(sql`${table.decision} IS NULL AND ${table.replacedAt} IS NULL`),
  ]
)

export type ChapterReview = typeof chapterReviews.$inferSelect

// What was said about the thesis, by the supervisor or the defence panel, with the
// team's answer. A point is never edited or deleted. Its status is worked out
// (lib/thesis-feedback.ts).
export const defenceFeedback = pgTable(
  "defence_feedback",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: projectColumn(),
    // 3 is FB-03.
    number: integer().notNull(),
    loggedBy: personColumn("logged_by").notNull(),
    loggedAt: timeColumn("logged_at").notNull(),
    saidBy: feedbackSourceEnum("said_by").notNull(),
    comment: text().notNull(),
    // The chapters' screens, such as 02G-CH-07.
    chapters: text().array().notNull(),
    owners: roleEnum().array().notNull(),
    targetDate: date("target_date"),
    answer: text(),
    answeredBy: personColumn("answered_by"),
    answeredAt: timeColumn("answered_at"),
    // The supervisor's words when they asked again, until the team answers. The earlier
    // answer stays beside them.
    askedAgain: text("asked_again"),
    askedAgainBy: personColumn("asked_again_by"),
    askedAgainAt: timeColumn("asked_again_at"),
    closedBy: personColumn("closed_by"),
    closedAt: timeColumn("closed_at"),
  },
  (table) => [
    check("defence_feedback_number", sql`${table.number} >= 1`),
    check(
      "defence_feedback_comment",
      sql`char_length(${table.comment}) BETWEEN 1 AND 2000`
    ),
    check(
      "defence_feedback_about",
      sql`cardinality(${table.chapters}) >= 1 AND cardinality(${table.owners}) >= 1
        AND ${table.owners} <@ ARRAY['PL', 'DE', 'AN', 'CA', 'TE']::role[]`
    ),
    check(
      "defence_feedback_answer",
      sql`(${table.answer} IS NULL) = (${table.answeredAt} IS NULL)
        AND (${table.answeredBy} IS NULL) = (${table.answeredAt} IS NULL)
        AND (${table.answer} IS NULL OR char_length(${table.answer}) BETWEEN 1 AND 2000)`
    ),
    check(
      "defence_feedback_asked_again",
      sql`(${table.askedAgain} IS NULL) = (${table.askedAgainAt} IS NULL)
        AND (${table.askedAgainBy} IS NULL) = (${table.askedAgainAt} IS NULL)
        AND (${table.askedAgain} IS NULL OR (${table.answer} IS NOT NULL AND char_length(${table.askedAgain}) BETWEEN 1 AND 1000))`
    ),
    check(
      "defence_feedback_closed",
      sql`(${table.closedBy} IS NULL) = (${table.closedAt} IS NULL)`
    ),
    uniqueIndex("defence_feedback_number_unique").on(
      table.projectId,
      table.number
    ),
    index("defence_feedback_open_idx")
      .on(table.projectId)
      .where(sql`${table.closedAt} IS NULL`),
  ]
)

export type DefenceFeedback = typeof defenceFeedback.$inferSelect
