import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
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
} from "drizzle-orm/pg-core"

import {
  aiPurposes,
  aiRequestStates,
  aiSuggestionStates,
  type AiSuggestionSort,
  type SuggestedCells,
} from "../ai-lists"

import { meetingMinutes } from "./minutes"

export const aiPurposeEnum = pgEnum("ai_purpose", aiPurposes)

export const aiRequestStateEnum = pgEnum("ai_request_state", aiRequestStates)

export const aiSuggestionStateEnum = pgEnum(
  "ai_suggestion_state",
  aiSuggestionStates
)

// Each time a project asked the AI (server/ai/requests.ts). It holds nothing of what was
// sent or answered, and stays when what it was for is deleted, so deleting a draft gives
// a project no more requests.
export const aiRequests = pgTable(
  "ai_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    purpose: aiPurposeEnum().notNull(),
    minutesId: uuid("minutes_id").references(() => meetingMinutes.id, {
      onDelete: "set null",
    }),
    toolId: text("tool_id"),
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    state: aiRequestStateEnum().notNull().default("running"),
    // A short code, never a text of the AI.
    failureCode: text("failure_code"),
    model: text().notNull(),
    // Unknown while it runs, and for one that got no answer.
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
  },
  (table) => [
    index("ai_requests_project_idx").on(table.projectId, table.askedAt),
    index("ai_requests_minutes_idx").on(table.minutesId),
    index("ai_requests_screen_idx").on(table.projectId, table.toolId),
    uniqueIndex("ai_requests_one_running")
      .on(table.projectId)
      .where(sql`${table.state} = 'running'`),
    check("ai_requests_not_system", notSystemPerson(table.askedBy)),
    check(
      "ai_requests_failed",
      sql`(${table.state} = 'failed') = (${table.failureCode} IS NOT NULL)`
    ),
  ]
)

export type AiRequest = typeof aiRequests.$inferSelect

// What the AI proposed. It changes nothing until a student accepts it. The database
// refuses to change one that was decided, and what one proposes (0043_ai_suggestions.sql).
export const aiSuggestions = pgTable(
  "ai_suggestions",
  {
    id: uuid().primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => aiRequests.id, { onDelete: "restrict" }),
    minutesId: uuid("minutes_id").references(() => meetingMinutes.id, {
      onDelete: "cascade",
    }),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    toolId: text("tool_id"),
    // For a screen suggestion: "change", "note", or "addition". Null for minutes.
    sort: text("sort").$type<AiSuggestionSort>(),
    // The rule kind for a screen suggestion, such as "another_way". Null for minutes.
    kind: text("kind"),
    // The column of a screen table this suggestion targets, when relevant.
    columnKey: text("column_key"),
    // The explanation shown to students on a screen suggestion.
    why: text("why"),
    // List option texts referenced by a note, in order, so letters can move safely.
    optionTexts: jsonb("option_texts").$type<string[]>(),
    // Its place in the answer.
    place: integer().notNull(),
    // The key of the form's table.
    tableKey: text("table_key").notNull(),
    // The row it changes, or none for a new row.
    rowId: text("row_id"),
    cells: jsonb().$type<SuggestedCells>().notNull(),
    // What those cells held when the AI read them, "" for an empty one.
    held: jsonb().$type<SuggestedCells>().notNull(),
    // The words it rests on.
    quote: text().notNull(),
    state: aiSuggestionStateEnum().notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // The row it became, or changed.
    acceptedRow: text("accepted_row"),
  },
  (table) => [
    index("ai_suggestions_minutes_idx").on(table.minutesId, table.state),
    index("ai_suggestions_screen_idx").on(
      table.projectId,
      table.toolId,
      table.state
    ),
    index("ai_suggestions_request_idx").on(table.requestId, table.place),
    check(
      "ai_suggestions_owner",
      sql`(${table.minutesId} IS NOT NULL) <> (${table.projectId} IS NOT NULL AND ${table.toolId} IS NOT NULL)`
    ),
    check(
      "ai_suggestions_screen_fields",
      sql`(${table.projectId} IS NULL) OR (${table.sort} IN ('change', 'note', 'addition') AND ${table.kind} IS NOT NULL AND ${table.why} IS NOT NULL)`
    ),
    check(
      "ai_suggestions_decided",
      sql`(${table.state} = 'pending') = (${table.decidedAt} IS NULL)
        AND (${table.decidedAt} IS NULL) = (${table.decidedBy} IS NULL)`
    ),
    check(
      "ai_suggestions_accepted",
      sql`(${table.state} = 'accepted') = (${table.acceptedRow} IS NOT NULL)`
    ),
  ]
)

export type AiSuggestion = typeof aiSuggestions.$inferSelect
