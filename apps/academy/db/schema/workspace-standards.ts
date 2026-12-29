import { people } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"

import { standardKinds, standardLengths } from "../standard-lists"
import { workspaces } from "./workspaces"

export const standardKindEnum = pgEnum("standard_kind", standardKinds)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

const lengthOf = (column: AnyPgColumn, most: number) =>
  sql`char_length(${column}) BETWEEN 1 AND ${sql.raw(String(most))}`

// The standards and methods a workspace's owner wrote for its teams, beside IMHOGEN's in
// lib/standards.ts. A removed one stays, marked, and is never shown again. That no two
// are the same is checked with the workspace's row held (server/standards/).
export const workspaceStandards = pgTable(
  "workspace_standards",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    kind: standardKindEnum().notNull(),
    code: text(),
    name: text().notNull(),
    usedFor: text("used_for").notNull(),
    // Empty while it is not written. The entry is then marked Placeholder.
    text: text(),
    addedBy: personColumn("added_by").notNull(),
    addedAt: timeColumn("added_at").notNull(),
    // At first, who added it and when. An edit sends the time back, so it is written by
    // the app in whole milliseconds, as a page can hold no more.
    changedBy: personColumn("changed_by").notNull(),
    changedAt: timeColumn("changed_at").notNull(),
    removedBy: personColumn("removed_by"),
    removedAt: timeColumn("removed_at"),
  },
  (table) => [
    check(
      "workspace_standards_code_length",
      lengthOf(table.code, standardLengths.code)
    ),
    check(
      "workspace_standards_name_length",
      lengthOf(table.name, standardLengths.name)
    ),
    check(
      "workspace_standards_used_for_length",
      lengthOf(table.usedFor, standardLengths.usedFor)
    ),
    check(
      "workspace_standards_text_length",
      lengthOf(table.text, standardLengths.text)
    ),
    check(
      "workspace_standards_removed",
      sql`(${table.removedBy} IS NULL) = (${table.removedAt} IS NULL)`
    ),
    index("workspace_standards_workspace_id_idx")
      .on(table.workspaceId)
      .where(sql`${table.removedAt} IS NULL`),
  ]
)
