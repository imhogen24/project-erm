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
  aiSuggestionModes,
  aiSuggestionSources,
  aiSuggestionStates,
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

export const aiSuggestionModeEnum = pgEnum(
  "ai_suggestion_mode",
  aiSuggestionModes
)

export const aiSuggestionSourceEnum = pgEnum(
  "ai_suggestion_source",
  aiSuggestionSources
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
    index("ai_requests_project_purpose_idx").on(
      table.projectId,
      table.purpose,
      table.askedAt
    ),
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
    check(
      "ai_requests_purpose_target",
      sql`(${table.purpose} = 'minutes') = (${table.toolId} IS NULL)
        AND (${table.toolId} IS NULL OR ${table.minutesId} IS NULL)`
    ),
  ]
)

export type AiRequest = typeof aiRequests.$inferSelect

// What the AI or the app proposed. It changes nothing until a student accepts it. The
// database refuses to change one that was decided, and what one proposes
// (0043_ai_suggestions.sql).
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
    // Its place in the answer.
    place: integer().notNull(),
    // The key of the form's table, or "" for a screen's top-level field.
    tableKey: text("table_key").notNull(),
    // The row it changes or notes, or none for a new row, a field or a whole table. A section
    // of a chapter has no ID, so one is known by its heading.
    rowId: text("row_id"),
    // A second row of the same screen when a finding names two rows.
    secondRowId: text("second_row_id"),
    // Its table, for a warning whose second row is in another one.
    secondTableKey: text("second_table_key"),
    // The rest of the place of a warning, or of a note whose `held` does not say it
    // (`WarningPlace`): the column of its cell, or none for a whole table, and in a grid the
    // item, "" for a cell of the row's own.
    cellKey: text("cell_key"),
    itemId: text("item_id"),
    // Stored as text so a workbook's own kind needs no migration. Empty for minutes and drafts.
    kind: text("kind"),
    // Why it was flagged (the AI's reason or the app's sentence). Empty for minutes and drafts.
    reason: text("reason"),
    // Whether it proposes new cell values, an addition, or only a note.
    mode: aiSuggestionModeEnum().notNull().default("change"),
    // Whether the AI or the app itself found it.
    source: aiSuggestionSourceEnum().notNull().default("ai"),
    // Only a warning has one: a note of the app that follows the numbers on the screen. It
    // stays the same while they change: the ID of the row, or what a table warning is about.
    warningKey: text("warning_key"),
    // What the AI says to try about a warning, once checked. None where the app's own shows.
    advice: text("advice"),
    // What a warning said as it was dismissed, which may be newer than its reason. It stays
    // away while it says the same. For a note of the app that follows the answers, what it
    // named then, as a list.
    dismissedSentence: text("dismissed_sentence"),
    cells: jsonb().$type<SuggestedCells>().notNull(),
    // What those cells held when the AI read them, "" for an empty one.
    held: jsonb().$type<SuggestedCells>().notNull(),
    // The words it rests on, "" for a note found by the app.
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
    // A draft from approved work, which has sources, says neither.
    check(
      "ai_suggestions_screen_fields",
      sql`${table.recordId} IS NULL OR ${table.sources} IS NOT NULL OR (${table.kind} IS NOT NULL AND ${table.reason} IS NOT NULL)`
    ),
    check(
      "ai_suggestions_note_cells",
      sql`${table.mode} <> 'note' OR ${table.cells} = '{}'::jsonb`
    ),
    check(
      "ai_suggestions_app_note",
      sql`${table.source} <> 'app' OR (${table.mode} = 'note' AND ${table.quote} = '')`
    ),
    check(
      "ai_suggestions_warning",
      sql`CASE WHEN ${table.warningKey} IS NULL
        THEN ${table.advice} IS NULL
          AND (${table.dismissedSentence} IS NULL OR ${table.source} = 'app')
          AND (num_nonnulls(${table.cellKey}, ${table.itemId}, ${table.secondTableKey}) = 0
            OR (${table.mode} = 'note' AND ${table.recordId} IS NOT NULL))
        ELSE ${table.source} = 'app' AND ${table.recordId} IS NOT NULL END`
    ),
    check(
      "ai_suggestions_decided",
      sql`(${table.state} = 'pending') = (${table.decidedAt} IS NULL)
        AND (${table.decidedAt} IS NULL) = (${table.decidedBy} IS NULL)`
    ),
    check(
      "ai_suggestions_accepted",
      sql`(${table.state} <> 'accepted' AND ${table.acceptedRow} IS NULL)
        OR (${table.state} = 'accepted' AND ${table.mode} <> 'note' AND (${table.minutesId} IS NULL OR ${table.acceptedRow} IS NOT NULL))`
    ),
  ]
)

export type AiSuggestion = typeof aiSuggestions.$inferSelect
