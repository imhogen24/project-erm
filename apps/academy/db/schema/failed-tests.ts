import { notSystemPerson, people } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { projectPhases, workbookEnum } from "./phases"

// Why a test of a phase failed, or was not run, and what should be done next, by the
// test's ID, such as TST-06. The team writes it, for a thesis-only pass
// (server/phases/explain-test.ts). It stays when the test passes later, and when the
// phase opens for a change.
export const phaseTestExplanations = pgTable(
  "phase_test_explanations",
  {
    projectId: uuid("project_id").notNull(),
    workbook: workbookEnum().notNull(),
    testId: text("test_id").notNull(),
    why: text().notNull(),
    next: text().notNull(),
    // Goes up with every change, so a signature given before one no longer counts,
    // also when the text is changed back.
    revision: integer().notNull().default(1),
    changedBy: uuid("changed_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.workbook, table.testId] }),
    foreignKey({
      name: "phase_test_explanations_phase_fk",
      columns: [table.projectId, table.workbook],
      foreignColumns: [projectPhases.projectId, projectPhases.workbook],
    }).onDelete("restrict"),
    check(
      "phase_test_explanations_not_system",
      notSystemPerson(table.changedBy)
    ),
    check(
      "phase_test_explanations_texts",
      sql`char_length(${table.why}) BETWEEN 1 AND 1000
        AND char_length(${table.next}) BETWEEN 1 AND 1000`
    ),
  ]
)

export type PhaseTestExplanation = typeof phaseTestExplanations.$inferSelect
