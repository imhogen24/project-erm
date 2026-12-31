import {
  files,
  notSystemPerson,
  people,
  projects,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"

import {
  appFeedbackActions,
  appFeedbackParts,
  appFeedbackRoles,
} from "../app-feedback-lists"
import { workbookEnum } from "./phases"
import { supervisorGroups } from "./supervisors"

export const appFeedbackRoleEnum = pgEnum("app_feedback_role", appFeedbackRoles)

export const appFeedbackPartEnum = pgEnum("app_feedback_part", appFeedbackParts)

export const appFeedbackActionEnum = pgEnum(
  "app_feedback_action",
  appFeedbackActions
)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// What somebody thinks of Academy. What they sent never changes, only whether they allow a
// quote, whether staff reviewed it, and the quote. Its state is not stored: read it with
// `appFeedbackState` (lib/app-feedback.ts).
export const appFeedback = pgTable(
  "app_feedback",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Made when the form opens, so sending it twice saves one.
    formId: uuid("form_id").notNull(),
    personId: personColumn("person_id").notNull(),
    role: appFeedbackRoleEnum().notNull(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    // The department or association, for one of its contacts only.
    groupId: uuid("group_id").references(() => supervisorGroups.id, {
      onDelete: "restrict",
    }),
    part: appFeedbackPartEnum().notNull(),
    // The phase, on the project's route.
    workbook: workbookEnum(),
    // From 5, strongly agree, to 1, strongly disagree.
    rating: integer().notNull(),
    // Empty when nothing was written.
    worksWell: text("works_well").notNull(),
    toImprove: text("to_improve").notNull(),
    // The screenshot, which belongs to no project.
    fileId: uuid("file_id")
      .unique()
      .references(() => files.id, { onDelete: "restrict" }),
    sentAt: timeColumn("sent_at").notNull().defaultNow(),
    allowsQuote: boolean("allows_quote").notNull().default(false),
    reviewedBy: personColumn("reviewed_by"),
    reviewedAt: timeColumn("reviewed_at"),
    // Exactly what the public reads, with the marks where words were left out. Only while
    // it is published.
    quote: text(),
    // As it was when the quote was published. None for a team that only typed a name.
    quoteInstitution: text("quote_institution"),
    publishedBy: personColumn("published_by"),
    publishedAt: timeColumn("published_at"),
  },
  (table) => [
    unique("app_feedback_form").on(table.personId, table.formId),
    check("app_feedback_not_system", notSystemPerson(table.personId)),
    check("app_feedback_rating", sql`${table.rating} BETWEEN 1 AND 5`),
    check(
      "app_feedback_texts",
      sql`char_length(${table.worksWell}) <= 2000 AND char_length(${table.toImprove}) <= 2000
        AND (${table.worksWell} <> '' OR ${table.toImprove} <> '')`
    ),
    check(
      "app_feedback_about",
      sql`(${table.groupId} IS NOT NULL) = (${table.role} IN ('department_contact', 'association_contact'))
        AND num_nonnulls(${table.projectId}, ${table.groupId}) <= 1
        AND (${table.workbook} IS NULL OR ${table.projectId} IS NOT NULL)`
    ),
    // Nobody could check the role behind a quote without one of the two.
    check(
      "app_feedback_permission",
      sql`NOT ${table.allowsQuote} OR (${table.worksWell} <> '' AND num_nonnulls(${table.projectId}, ${table.groupId}) = 1)`
    ),
    check(
      "app_feedback_reviewed",
      sql`(${table.reviewedBy} IS NULL) = (${table.reviewedAt} IS NULL)`
    ),
    // A quote never stands without the writer's permission.
    check(
      "app_feedback_quote",
      sql`num_nonnulls(${table.quote}, ${table.publishedBy}, ${table.publishedAt}) IN (0, 3)
        AND (${table.quote} IS NULL OR (${table.allowsQuote} AND ${table.reviewedAt} IS NOT NULL AND ${table.quote} <> ''))
        AND (${table.quoteInstitution} IS NULL OR ${table.quote} IS NOT NULL)`
    ),
    index("app_feedback_sent_at_idx").on(table.sentAt),
  ]
)

export type AppFeedback = typeof appFeedback.$inferSelect

// One line for each step, written with the step. A database rule refuses any UPDATE or
// DELETE on it.
export const appFeedbackHistory = pgTable(
  "app_feedback_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    feedbackId: uuid("feedback_id")
      .notNull()
      .references(() => appFeedback.id, { onDelete: "restrict" }),
    actorId: personColumn("actor_id").notNull(),
    action: appFeedbackActionEnum().notNull(),
    // Only for a quote that was published: its words.
    quote: text(),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    check(
      "app_feedback_history_quote",
      sql`(${table.quote} IS NOT NULL) = (${table.action} = 'published')`
    ),
    index("app_feedback_history_feedback_id_idx").on(table.feedbackId),
  ]
)
