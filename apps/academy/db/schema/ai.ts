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
  aiEntryKinds,
  aiPurposes,
  aiRequestStates,
  aiSuggestionStates,
  type SuggestedCells,
  type WarningPlace,
  type SuggestionSource,
} from "../ai-lists"

import { meetingMinutes } from "./minutes"

export const aiPurposeEnum = pgEnum("ai_purpose", aiPurposes)

export const aiRequestStateEnum = pgEnum("ai_request_state", aiRequestStates)

export const aiSuggestionStateEnum = pgEnum(
  "ai_suggestion_state",
  aiSuggestionStates
)

export const aiEntryKindEnum = pgEnum("ai_entry_kind", aiEntryKinds)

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

// What the AI proposed, or a warning the app found on a screen. It changes nothing until
// a student decides it. The database refuses to change one that was decided, and what one
// proposes (0043_ai_suggestions.sql).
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
    entryKind: aiEntryKindEnum("entry_kind").notNull().default("suggestion"),
    // The kind of a warning or note on a screen, such as "mesh_too_coarse".
    kind: text("kind"),
    // Stays the same while the numbers change: the row ID or what a table warning is about.
    warningKey: text("warning_key"),
    placeData: jsonb("place_data").$type<WarningPlace>(),
    // The sentence worked out by the app for a warning, or the Why of a note.
    sentence: text("sentence"),
    // Checked advice from the AI for a warning, or null when the app's own advice is used.
    advice: text("advice"),
    // What the warning said as it was dismissed, which its numbers may have changed since
    // the check. While it says the same it stays away.
    dismissedSentence: text("dismissed_sentence"),
    // Its place in the answer.
    place: integer().notNull(),
    // The key of the form's table (or field for a screen entry).
    tableKey: text("table_key").notNull(),
    // The row it changes or is about, or none for a new row or a whole table. A section
    // of a chapter has no ID, so one is known by its heading.
    rowId: text("row_id"),
    cells: jsonb().$type<SuggestedCells>().notNull(),
    // What those cells held when the AI read them, "" for an empty one.
    held: jsonb().$type<SuggestedCells>().notNull(),
    // The words it rests on ("" for an app-worked warning).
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
      "ai_suggestions_decided",
      sql`(${table.state} = 'pending') = (${table.decidedAt} IS NULL)
        AND (${table.decidedAt} IS NULL) = (${table.decidedBy} IS NULL)`
    ),
    check(
      "ai_suggestions_accepted",
      sql`(${table.state} = 'accepted') = (${table.acceptedRow} IS NOT NULL)`
    ),
    check(
      "ai_suggestions_warning_fields",
      sql`(${table.entryKind} <> 'warning') OR (${table.kind} IS NOT NULL AND ${table.warningKey} IS NOT NULL AND ${table.placeData} IS NOT NULL AND ${table.sentence} IS NOT NULL)`
    ),
  ]
)

export type AiSuggestion = typeof aiSuggestions.$inferSelect
