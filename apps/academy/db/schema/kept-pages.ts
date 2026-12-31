import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"

import { keptKinds } from "../kept-page-lists"

import { meetingMinutes } from "./minutes"

export const keptKindEnum = pgEnum("kept_page_kind", keptKinds)

// The pages a person has open in a project, and those they pinned: one row for one page of
// one person, which goes once it is neither. Only that person ever reads it, and it gives no
// right: each page is checked again whenever it is shown (server/kept-pages/). It says what
// the page is and never its address. These are bookmarks, so they have no audit line.
export const keptPages = pgTable(
  "kept_pages",
  {
    id: uuid().primaryKey().defaultRandom(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    // None for a page outside a project.
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    kind: keptKindEnum().notNull(),
    // The ID of a screen, such as 02A-P1.6, or the key of a page of the menu
    // (lib/menu-pages.ts). Empty for minutes, which have a column that lets their row go
    // with them.
    key: text(),
    minutesId: uuid("minutes_id").references(() => meetingMinutes.id, {
      onDelete: "cascade",
    }),
    // Since when it is open, which is its place, and when it was last looked at.
    openedAt: timestamp("opened_at", { withTimezone: true }),
    seenAt: timestamp("seen_at", { withTimezone: true }),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
  },
  (table) => [
    unique("kept_pages_once")
      .on(
        table.personId,
        table.projectId,
        table.kind,
        table.key,
        table.minutesId
      )
      .nullsNotDistinct(),
    index("kept_pages_minutes_id_idx").on(table.minutesId),
    check("kept_pages_not_system", notSystemPerson(table.personId)),
    check(
      "kept_pages_which",
      sql`(${table.kind} = 'minutes') = (${table.minutesId} IS NOT NULL)
        AND (${table.kind} = 'minutes') = (${table.key} IS NULL)`
    ),
    check(
      "kept_pages_key",
      sql`char_length(${table.key}) BETWEEN 1 AND 100 AND position('/' in ${table.key}) = 0`
    ),
    check(
      "kept_pages_in_project",
      sql`${table.kind} = 'page' OR ${table.projectId} IS NOT NULL`
    ),
    // A page of the menu is never open: it is always in the menu.
    check(
      "kept_pages_open",
      sql`(${table.openedAt} IS NULL) = (${table.seenAt} IS NULL)
        AND (${table.kind} <> 'page' OR ${table.openedAt} IS NULL)`
    ),
    check(
      "kept_pages_kept",
      sql`${table.openedAt} IS NOT NULL OR ${table.pinnedAt} IS NOT NULL`
    ),
  ]
)
