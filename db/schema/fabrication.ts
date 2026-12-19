import { sql } from "drizzle-orm"
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { people, projects } from "./access"
import type { JsonValue } from "./records"

export const workCellStatuses = ["in_use", "idle"] as const

export type WorkCellStatus = (typeof workCellStatuses)[number]

export const workCellStatusEnum = pgEnum("work_cell_status", workCellStatuses)

// A machine or work cell of the shop floor, kept by the Workshop Supervisor
// on the company-wide fabrication page (D8): whether it is in use, and the
// project in fabrication it works on. Its name is unique in any case.
export const workCells = pgTable(
  "work_cells",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    status: workCellStatusEnum().notNull().default("idle"),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("work_cells_name_unique").on(sql`lower(${table.name})`),
  ]
)

export const workCellActions = ["added", "changed", "removed", "freed"] as const

export const workCellActionEnum = pgEnum("work_cell_action", workCellActions)

// One line per change to a machine, with who made it, as the audit log keeps
// a record's: never changed or deleted (a database trigger refuses it). It
// keeps the machine's name, so a removed machine's history still reads.
export const workCellLog = pgTable(
  "work_cell_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    workCellId: uuid("work_cell_id").notNull(),
    name: text().notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    action: workCellActionEnum().notNull(),
    oldValue: jsonb("old_value").$type<JsonValue>(),
    newValue: jsonb("new_value").$type<JsonValue>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("work_cell_log_work_cell_id_idx").on(table.workCellId)]
)
