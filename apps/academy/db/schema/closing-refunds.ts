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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { handPayments, refundStates } from "../closing-lists"
import { closingCharges, closingPayments } from "./closing-payments"
import { vouchers } from "./vouchers"

export const refundStateEnum = pgEnum("refund_state", refundStates)

export const handPaymentEnum = pgEnum("hand_payment", handPayments)

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

const personColumn = (name: string) =>
  uuid(name).references(() => people.id, { onDelete: "restrict" })

// One time a voucher was used: it settled `paymentId` of a project. Taken back, its place
// on the voucher is free again. Database rules refuse a DELETE, and any change but to
// take it back once.
export const voucherUses = pgTable(
  "voucher_uses",
  {
    id: uuid().primaryKey().defaultRandom(),
    voucherId: uuid("voucher_id")
      .notNull()
      .references(() => vouchers.id, { onDelete: "restrict" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    paymentId: uuid("payment_id")
      .notNull()
      .unique()
      .references(() => closingPayments.id, { onDelete: "restrict" }),
    usedBy: personColumn("used_by").notNull(),
    usedAt: timeColumn("used_at").notNull(),
    takenBackBy: personColumn("taken_back_by"),
    takenBackAt: timeColumn("taken_back_at"),
    takeBackReason: text("take_back_reason"),
  },
  (table) => [
    uniqueIndex("voucher_uses_in_force_unique")
      .on(table.projectId)
      .where(sql`${table.takenBackAt} IS NULL`),
    index("voucher_uses_voucher_idx").on(table.voucherId),
    check(
      "voucher_uses_taken_back",
      sql`num_nonnulls(${table.takenBackBy}, ${table.takenBackAt}, ${table.takeBackReason}) IN (0, 3)`
    ),
    check("voucher_uses_not_system", notSystemPerson(table.usedBy)),
  ]
)

export type VoucherUse = typeof voucherUses.$inferSelect

// Money of one charge that goes back to whoever paid it, saved before the provider is
// asked. The amount is in the smallest unit of the charge's currency, pesewas for GHS.
// Database rules refuse a DELETE and any change to what was refunded, to whom and why.
export const closingRefunds = pgTable(
  "closing_refunds",
  {
    id: uuid().primaryKey().defaultRandom(),
    chargeId: uuid("charge_id")
      .notNull()
      .references(() => closingCharges.id, { onDelete: "restrict" }),
    amount: integer().notNull(),
    // What Academy and the provider both call it.
    reference: text().notNull().unique("closing_refunds_reference_unique"),
    // The team never sees it.
    reason: text().notNull(),
    state: refundStateEnum().notNull().default("on_its_way"),
    // Why the provider says it failed, in its own short words.
    errorCode: text("error_code"),
    createdBy: personColumn("created_by").notNull(),
    createdAt: timeColumn("created_at").notNull(),
    // When it arrived, failed or was marked as paid back.
    finishedAt: timeColumn("finished_at"),
    handHow: handPaymentEnum("hand_how"),
    handReference: text("hand_reference"),
    handPaidOn: date("hand_paid_on"),
    handBy: personColumn("hand_by"),
  },
  (table) => [
    index("closing_refunds_charge_idx").on(table.chargeId),
    // It is also what the hourly job asks about.
    uniqueIndex("closing_refunds_on_its_way_unique")
      .on(table.chargeId)
      .where(sql`${table.state} = 'on_its_way'`),
    check("closing_refunds_amount", sql`${table.amount} > 0`),
    check(
      "closing_refunds_reason",
      sql`char_length(${table.reason}) BETWEEN 1 AND 500`
    ),
    check(
      "closing_refunds_finished",
      sql`(${table.state} = 'on_its_way') = (${table.finishedAt} IS NULL)`
    ),
    check(
      "closing_refunds_by_hand",
      sql`num_nonnulls(${table.handHow}, ${table.handReference}, ${table.handPaidOn}, ${table.handBy})
        = CASE WHEN ${table.state} = 'by_hand' THEN 4 ELSE 0 END`
    ),
    check("closing_refunds_not_system", notSystemPerson(table.createdBy)),
  ]
)

export type ClosingRefund = typeof closingRefunds.$inferSelect
