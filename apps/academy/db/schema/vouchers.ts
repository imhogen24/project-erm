import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { voucherActions } from "../voucher-lists"
import { supervisorGroups } from "./supervisors"

export const voucherActionEnum = pgEnum("voucher_action", voucherActions)

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// One code that as many teams can use as their department paid for. Its state is
// not stored: read it with `voucherState` (lib/vouchers.ts). Database rules refuse a
// group that is no department, any change but to the last day and the stop, any change
// once it is stopped, and any DELETE.
export const vouchers = pgTable(
  "vouchers",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Sent by the dialog that made it, so pressing Create twice makes one.
    dialogId: uuid("dialog_id").notNull().unique(),
    // The bare 12 characters, as `readCode` gives them.
    code: text().notNull().unique(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => supervisorGroups.id, { onDelete: "restrict" }),
    teams: integer().notNull(),
    // What the department paid for all teams, at the price of that day.
    amountPesewas: integer("amount_pesewas").notNull(),
    paymentReference: text("payment_reference").notNull(),
    paidOn: date("paid_on").notNull(),
    // It can be used on this day too.
    lastDay: date("last_day").notNull(),
    createdBy: personColumn("created_by").notNull(),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
    stoppedBy: personColumn("stopped_by"),
    stoppedAt: timeColumn("stopped_at"),
    stopReason: text("stop_reason"),
  },
  (table) => [
    check("vouchers_teams", sql`${table.teams} >= 10`),
    check("vouchers_amount", sql`${table.amountPesewas} > 0`),
    check("vouchers_code", sql`${table.code} ~ '^[A-HJKMNP-Z2-9]{12}$'`),
    check(
      "vouchers_payment_reference",
      sql`char_length(${table.paymentReference}) BETWEEN 1 AND 100`
    ),
    // All three or none. A check that comes out null passes, so each part tests
    // for null.
    check(
      "vouchers_stopped",
      sql`num_nonnulls(${table.stoppedBy}, ${table.stoppedAt}, ${table.stopReason}) IN (0, 3)
        AND (${table.stopReason} IS NULL OR char_length(${table.stopReason}) BETWEEN 1 AND 500)`
    ),
    check("vouchers_not_system", notSystemPerson(table.createdBy)),
    index("vouchers_group_id_idx").on(table.groupId),
  ]
)

export type Voucher = typeof vouchers.$inferSelect

// One line per change to a voucher, written with the change. A database rule refuses
// any UPDATE or DELETE on it.
export const voucherHistory = pgTable(
  "voucher_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    actorId: personColumn("actor_id").notNull(),
    action: voucherActionEnum().notNull(),
    // Only for a changed last day.
    oldLastDay: date("old_last_day"),
    newLastDay: date("new_last_day"),
    // Only for a stop, and for a use that was taken back.
    reason: text(),
    // Only for a use, and one that was taken back: the project that used it.
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    createdAt: timeColumn("created_at").notNull().defaultNow(),
  },
  (table) => [
    check(
      "voucher_history_fields",
      // As text: a value just added to a list cannot be used in the same migration.
      sql`(${table.projectId} IS NOT NULL) = (${table.action}::text IN ('used', 'taken_back'))
        AND CASE ${table.action}::text
        WHEN 'last_day_changed' THEN num_nonnulls(${table.oldLastDay}, ${table.newLastDay}) = 2 AND ${table.reason} IS NULL
        WHEN 'stopped' THEN num_nonnulls(${table.oldLastDay}, ${table.newLastDay}) = 0 AND ${table.reason} IS NOT NULL
        WHEN 'taken_back' THEN num_nonnulls(${table.oldLastDay}, ${table.newLastDay}) = 0 AND ${table.reason} IS NOT NULL
        ELSE num_nonnulls(${table.oldLastDay}, ${table.newLastDay}, ${table.reason}) = 0
      END`
    ),
    index("voucher_history_voucher_id_idx").on(table.voucherId),
  ]
)
