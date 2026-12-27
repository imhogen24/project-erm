import {
  notSystemPerson,
  people,
  projects,
  type JsonObject,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { projectPhases, workbookEnum } from "./phases"

// A project that was started from a result of another one's approved work, by the
// new project: it has at most one source. A database rule refuses any UPDATE or
// DELETE. Whether a result is started, finished or waits again follows from the
// status of its project (server/linked/project-results.ts).
export const projectLinks = pgTable(
  "project_links",
  {
    projectId: uuid("project_id")
      .primaryKey()
      .references(() => projects.id, { onDelete: "restrict" }),
    sourceProjectId: uuid("source_project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    // The phase the result is in, and the number of its approved work then.
    workbook: workbookEnum().notNull(),
    version: integer().notNull(),
    // Such as EQ-02.
    resultId: text("result_id").notNull(),
    // Everything the result carried, as lib/carried-result.ts describes it. Read
    // it with `readCarried`.
    carried: jsonb().$type<JsonObject>().notNull(),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    foreignKey({
      name: "project_links_source_phase_fk",
      columns: [table.sourceProjectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check(
      "project_links_not_itself",
      sql`${table.projectId} <> ${table.sourceProjectId}`
    ),
    check("project_links_version", sql`${table.version} >= 1`),
    check("project_links_not_system", notSystemPerson(table.startedBy)),
    index("project_links_source_idx").on(
      table.sourceProjectId,
      table.workbook,
      table.resultId
    ),
  ]
)

export type ProjectLink = typeof projectLinks.$inferSelect
