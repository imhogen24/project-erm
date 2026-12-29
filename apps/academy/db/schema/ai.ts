import {
  notSystemPerson,
  people,
  projects,
  toolRecords,
} from "@imhogen/engine/db/schema"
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
  type SuggestionSource,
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
    // The screen it is for, which may have no record yet. None for minutes.
    toolId: text("tool_id"),
    // The names of the parts of approved work the AI did not get whole. None for a
    // request that sends no approved work.
    notRead: jsonb("not_read").$type<string[]>(),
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
    uniqueIndex("ai_requests_one_running")
      .on(table.projectId)
      .where(sql`${table.state} = 'running' AND ${table.toolId} IS NULL`),
    uniqueIndex("ai_requests_one_running_on_screen")
      .on(table.projectId, table.purpose, table.toolId)
      .where(sql`${table.state} = 'running' AND ${table.toolId} IS NOT NULL`),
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
    // What it is for: a set of minutes, or the record of a screen.
    minutesId: uuid("minutes_id").references(() => meetingMinutes.id, {
      onDelete: "cascade",
    }),
    recordId: uuid("record_id").references(() => toolRecords.id, {
      onDelete: "cascade",
    }),
    // For a check of a screen: what it does there, which of the screen's kinds it is, and
    // why, as the student reads it. None of the three for any other helper.
    sort: text("sort").$type<AiSuggestionSort>(),
    kind: text("kind"),
    why: text("why"),
    // The column it is about, when it is about one.
    columnKey: text("column_key"),
    // The items of a list a note is about, by their text, so letters can move safely.
    optionTexts: jsonb("option_texts").$type<string[]>(),
    // Its place in the answer.
    place: integer().notNull(),
    // The key of the form's table.
    tableKey: text("table_key").notNull(),
    // The row it changes, or none for a new row. A section of a chapter has no ID, so
    // one is known by its heading.
    rowId: text("row_id"),
    cells: jsonb().$type<SuggestedCells>().notNull(),
    // What those cells held when the AI read them, "" for an empty one.
    held: jsonb().$type<SuggestedCells>().notNull(),
    // The words it rests on.
    quote: text().notNull(),
    // The rows of approved work a drafted text rests on. None for one that rests on the
    // words of its own screen.
    sources: jsonb().$type<SuggestionSource[]>(),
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
    index("ai_suggestions_record_idx").on(table.recordId, table.state),
    index("ai_suggestions_request_idx").on(table.requestId, table.place),
    check(
      "ai_suggestions_for_one",
      sql`num_nonnulls(${table.minutesId}, ${table.recordId}) = 1`
    ),
    check(
      "ai_suggestions_of_check",
      sql`num_nonnulls(${table.sort}, ${table.kind}, ${table.why}) = 0
        OR (num_nonnulls(${table.sort}, ${table.kind}, ${table.why}, ${table.recordId}) = 4
          AND ${table.sort} IN ('change', 'note', 'addition'))`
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
