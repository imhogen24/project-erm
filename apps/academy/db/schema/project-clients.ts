import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

// People outside the team who may read a project's approved work in the client
// portal. They hold no project role, so every team page, screen, file and PDF
// refuses them by default. Removing keeps the row with who removed them and when.
export const projectClients = pgTable(
  "project_clients",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    removedBy: uuid("removed_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    check("project_clients_not_system", notSystemPerson(table.personId)),
    check(
      "project_clients_removed_by_not_system",
      sql`${table.removedBy} IS NULL OR ${notSystemPerson(table.removedBy)}`
    ),
    check(
      "project_clients_removed",
      sql`(${table.removedBy} IS NULL) = (${table.removedAt} IS NULL)`
    ),
    uniqueIndex("project_clients_active_unique")
      .on(table.projectId, table.personId)
      .where(sql`${table.removedAt} IS NULL`),
    index("project_clients_person_id_idx").on(table.personId),
    index("project_clients_project_id_idx").on(table.projectId),
  ]
)

export type ProjectClient = typeof projectClients.$inferSelect
