import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"

import {
  allPurchases,
  chargeStates,
  closingSettlements,
  paymentMethods,
} from "../closing-lists"
import { workspacePlanEnum, workspaces } from "./workspaces"

export const closingPurchaseEnum = pgEnum("closing_purchase", allPurchases)

export const closingSettlementEnum = pgEnum(
  "closing_settlement",
  closingSettlements
)

export const closingChargeStateEnum = pgEnum(
  "closing_charge_state",
  chargeStates
)

export const paymentMethodEnum = pgEnum("payment_method", paymentMethods)

const timeColumn = (name: string) => timestamp(name, { withTimezone: true })

// What is owed for one purchase, and how it is paid: the closing of a project, or a plan
// for a workspace. It belongs to exactly one of the two. The amount is the price of the
// day it was started, in pesewas. An ended one is history: money for it counts nothing. A
// project has at most one that has not ended, and a workspace at most one that is neither
// settled nor ended.
export const closingPayments = pgTable(
  "closing_payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "restrict",
    }),
    bought: closingPurchaseEnum().notNull(),
    amount: integer().notNull(),
    // Whether each student is asked for a share. The shares are never stored.
    isSplit: boolean("is_split").notNull().default(false),
    // The research payment that paid for this project too, for a covered one.
    coveredBy: uuid("covered_by").references(
      (): AnyPgColumn => closingPayments.id,
      { onDelete: "restrict" }
    ),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    startedAt: timeColumn("started_at").notNull(),
    settledHow: closingSettlementEnum("settled_how"),
    settledAt: timeColumn("settled_at"),
    endedAt: timeColumn("ended_at"),
    // Who took a settled fee back, by a refund of all of it or of its voucher. Null on a
    // payment that ended in any other way.
    takenBackBy: uuid("taken_back_by").references(() => people.id, {
      onDelete: "restrict",
    }),
    // The workspace's plan and its last day just before and after it was settled. A last
    // day before is null for a plan without one.
    planBefore: workspacePlanEnum("plan_before"),
    planEndsOnBefore: date("plan_ends_on_before", { mode: "string" }),
    planAfter: workspacePlanEnum("plan_after"),
    planEndsOnAfter: date("plan_ends_on_after", { mode: "string" }),
  },
  (table) => [
    uniqueIndex("closing_payments_open_unique")
      .on(table.projectId)
      .where(sql`${table.endedAt} IS NULL`),
    uniqueIndex("closing_payments_open_plan_unique")
      .on(table.workspaceId)
      .where(sql`${table.settledAt} IS NULL AND ${table.endedAt} IS NULL`),
    index("closing_payments_workspace_idx").on(table.workspaceId),
    check(
      "closing_payments_one_owner",
      sql`num_nonnulls(${table.projectId}, ${table.workspaceId}) = 1`
    ),
    // A workspace buys plans and a project its closing. As text, as below.
    check(
      "closing_payments_bought_by",
      sql`(${table.projectId} IS NOT NULL) = (${table.bought}::text IN ('project', 'research_with_design'))`
    ),
    // Nothing but money settles a plan, and then it says what changed.
    check(
      "closing_payments_plan",
      sql`CASE WHEN ${table.workspaceId} IS NOT NULL AND ${table.settledAt} IS NOT NULL
        THEN ${table.settledHow}::text = 'paid'
          AND num_nonnulls(${table.planBefore}, ${table.planAfter}, ${table.planEndsOnAfter}) = 3
        ELSE num_nonnulls(${table.planBefore}, ${table.planEndsOnBefore}, ${table.planAfter}, ${table.planEndsOnAfter}) = 0 END`
    ),
    // A research payment covers one design project at a time.
    uniqueIndex("closing_payments_covered_by_unique")
      .on(table.coveredBy)
      .where(sql`${table.endedAt} IS NULL`),
    // As text: a value just added to a list cannot be used in the same migration.
    check(
      "closing_payments_covered",
      sql`CASE WHEN ${table.coveredBy} IS NULL
        THEN ${table.settledHow}::text IS DISTINCT FROM 'covered'
        ELSE ${table.coveredBy} <> ${table.id}
          AND (${table.settledHow} IS NULL OR ${table.settledHow}::text = 'covered') END`
    ),
    check("closing_payments_amount", sql`${table.amount} > 0`),
    check(
      "closing_payments_settled",
      sql`(${table.settledAt} IS NULL) = (${table.settledHow} IS NULL)`
    ),
    check(
      "closing_payments_taken_back",
      sql`${table.takenBackBy} IS NULL OR num_nonnulls(${table.settledAt}, ${table.endedAt}) = 2`
    ),
    check("closing_payments_not_system", notSystemPerson(table.startedBy)),
  ]
)

export type ClosingPayment = typeof closingPayments.$inferSelect

// One try by one person to pay towards a payment, saved before the payment page opens.
// Money that arrived is `counted` and `too_much` together, in the smallest unit of
// `currency`. A database rule keeps a line that brought in money as it is.
export const closingCharges = pgTable(
  "closing_charges",
  {
    id: uuid().primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => closingPayments.id, { onDelete: "restrict" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    // What was asked for, in pesewas.
    amount: integer().notNull(),
    // What Academy and the provider both call it.
    reference: text().notNull().unique("closing_charges_reference_unique"),
    state: closingChargeStateEnum().notNull().default("open"),
    counted: integer(),
    tooMuch: integer("too_much"),
    // What of `counted` no longer counts, as it was given back. The rest is what counts.
    countedBack: integer("counted_back").notNull().default(0),
    // Of the money that arrived. Anything but GHS counts nothing.
    currency: text(),
    method: paymentMethodEnum(),
    // Why the provider says it failed, in its own short words.
    errorCode: text("error_code"),
    createdAt: timeColumn("created_at").notNull(),
    // When the person paid, as the provider says, and when Academy recorded it.
    paidAt: timeColumn("paid_at"),
    recordedAt: timeColumn("recorded_at"),
  },
  (table) => [
    index("closing_charges_payment_idx").on(table.paymentId),
    // What the hourly job asks about.
    index("closing_charges_unfinished_idx")
      .on(table.createdAt)
      .where(sql`${table.state} IN ('open', 'waiting', 'failed')`),
    check("closing_charges_amount", sql`${table.amount} > 0`),
    check(
      "closing_charges_paid",
      sql`CASE WHEN ${table.state} = 'paid'
        THEN ${table.counted} IS NOT NULL AND ${table.tooMuch} IS NOT NULL
          AND ${table.currency} IS NOT NULL AND ${table.paidAt} IS NOT NULL
          AND ${table.recordedAt} IS NOT NULL
          AND ${table.counted} >= 0 AND ${table.tooMuch} >= 0
          AND ${table.counted} + ${table.tooMuch} > 0
        ELSE ${table.counted} IS NULL AND ${table.tooMuch} IS NULL
          AND ${table.currency} IS NULL AND ${table.paidAt} IS NULL
          AND ${table.recordedAt} IS NULL END`
    ),
    check(
      "closing_charges_counts_cedis",
      sql`${table.counted} IS NULL OR ${table.counted} = 0 OR ${table.currency} = 'GHS'`
    ),
    check(
      "closing_charges_counted_back",
      sql`${table.countedBack} BETWEEN 0 AND coalesce(${table.counted}, 0)`
    ),
    check("closing_charges_not_system", notSystemPerson(table.personId)),
  ]
)

export type ClosingCharge = typeof closingCharges.$inferSelect

// When a student was asked for their share of a payment, of either kind, and whether they
// were reminded.
// A student who is asked again has a new line in place of the old one.
export const closingShareAsks = pgTable(
  "closing_share_asks",
  {
    id: uuid().primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => closingPayments.id, { onDelete: "restrict" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    askedAt: timeColumn("asked_at").notNull(),
    remindedAt: timeColumn("reminded_at"),
  },
  (table) => [
    unique("closing_share_asks_person_unique").on(
      table.paymentId,
      table.personId
    ),
    // What the hourly job reminds of.
    index("closing_share_asks_waiting_idx")
      .on(table.askedAt)
      .where(sql`${table.remindedAt} IS NULL`),
    check("closing_share_asks_not_system", notSystemPerson(table.personId)),
  ]
)
