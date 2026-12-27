import { projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { phaseStates } from "../project-lists"
import { workbooks } from "../workbook-list"

export const workbookEnum = pgEnum("workbook", workbooks)

export const phaseStateEnum = pgEnum("phase_state", phaseStates)

// The phases of a project that have opened, each known by its workbook. One
// with no row is not open yet. Two may be open at once: an approved phase can be
// opened again while a newer one is open. One that is skipped keeps its drafts.
export const projectPhases = pgTable(
  "project_phases",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    workbook: workbookEnum().notNull(),
    state: phaseStateEnum().notNull().default("open"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    // The number of the approved work, or of the work being changed while the
    // phase is open for a change (changes.ts).
    version: integer().notNull().default(1),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.workbook] }),
    check(
      "project_phases_approved",
      sql`${table.state} <> 'approved' OR ${table.approvedAt} IS NOT NULL`
    ),
    check("project_phases_version", sql`${table.version} >= 1`),
  ]
)

export type ProjectPhase = typeof projectPhases.$inferSelect
