import {
  type AnyPgColumn,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { people, projects } from "./access"
import { roleColumn } from "./app-lists"
import { toolRecords } from "./records"

// Someone a comment mentions, and their name as it stood then.
export type StoredMention = { personId: string; name: string }

// The team's comments on a tool's record, and the replies to them. A comment
// has no parent; a reply points at the comment it answers. The role is the
// one the author spoke as when they wrote it, so it stays the same if their
// roles change later. Resolving marks the comment, and with it its replies,
// as done; nothing is ever deleted. A reply goes when its comment goes, which
// only test clean-up does.
// One about a single row of a table names the table, what the row is known by and
// what it was called when the thread was started; a reply has those of its thread.
// They are empty for a comment about the whole screen
// (comments/comment-rows.ts).
export const recordComments = pgTable(
  "record_comments",
  {
    id: uuid().primaryKey().defaultRandom(),
    recordId: uuid("record_id")
      .notNull()
      .references(() => toolRecords.id, { onDelete: "restrict" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    parentId: uuid("parent_id").references(
      (): AnyPgColumn => recordComments.id,
      { onDelete: "cascade" }
    ),
    authorId: uuid("author_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    authorRole: roleColumn("author_role").notNull(),
    body: text().notNull(),
    fieldKey: text("field_key"),
    rowKey: text("row_key"),
    rowName: text("row_name"),
    mentions: jsonb().$type<StoredMention[]>(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("record_comments_record_id_idx").on(table.recordId),
    index("record_comments_parent_id_idx").on(table.parentId),
  ]
)
