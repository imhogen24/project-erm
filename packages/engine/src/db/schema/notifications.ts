import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { notSystemPerson, people, projects } from "./access"
import { notificationKindColumn } from "./app-lists"
import { toolRecords } from "./records"

// One row per person per dashboard notification. A database rule refuses any
// DELETE, and an UPDATE may only set an empty read_at, so a notification is
// never removed, only marked read. The path is inside the app, for example
// "/projects/<id>/tools/D1.2". The system person never receives one.
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    kind: notificationKindColumn().notNull(),
    title: text().notNull(),
    text: text(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    recordId: uuid("record_id").references(() => toolRecords.id, {
      onDelete: "restrict",
    }),
    path: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("notifications_person_id_created_at_idx").on(
      table.personId,
      table.createdAt.desc()
    ),
    check("notifications_not_system", notSystemPerson(table.personId)),
    check(
      "notifications_path_in_app",
      sql`${table.path} LIKE '/%' AND ${table.path} NOT LIKE '//%'`
    ),
  ]
)
