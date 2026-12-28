import { and, asc, eq } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  notifications,
  workspaceLog,
  workspaces,
  type Workspace,
} from "@/db/schema"
import { resetTestData, restoreSystemPerson } from "@/db/testing"
import type { PayWhat } from "@/lib/closing-choice"
import type { PlanChoice } from "@/lib/plan-page"
import { recordCharge } from "@/server/closing-fee/record-charge"
import { createFakeProvider } from "@/server/payments/fake"
import { createWorld } from "@/server/projects/testing"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"

import { changePurchase } from "./change-purchase"
import { payPurchase } from "./pay-purchase"
import { readPlan } from "./read-plan"
import { startPurchase } from "./start-purchase"

export const DAY = new Date("2027-01-04T10:00:00Z")

export const WHOLE: PlanChoice = { weeks: "16", how: "one" }

export const SPLIT: PlanChoice = { weeks: "16", how: "split" }

// A workspace of four students on Academy Free, with a lecturer outside it and a payment
// provider the test speaks for. Abla owns it.
export function createPlanWorld() {
  const world = createWorld()
  const { database, ctx, addPerson } = world
  let provider = createFakeProvider()

  const join = (team: { id: string; abla: string }, personId: string) =>
    addWorkspaceMember({
      ctx: ctx(team.abla),
      input: { workspaceId: team.id, personId },
    })

  const begin = world.once(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)

    const person = (name: string, persona: "student" | "lecturer") =>
      addPerson(
        name,
        `${name.split(" ")[0]!.toLowerCase()}@plan.example`,
        persona
      )

    const abla = await person("Abla Mensah", "student")
    const yaw = await person("Yaw Tetteh", "student")
    const adjoa = await person("Adjoa Darko", "student")
    const kwame = await person("Kwame Ofori", "student")
    const lecturer = await person("Efua Quaye", "lecturer")

    const { id } = await createWorkspace({
      ctx: ctx(abla),
      input: { name: "Cassava Washer Team 2026" },
    })

    const team = { id, abla, yaw, adjoa, kwame, lecturer }

    for (const personId of [yaw, adjoa, kwame]) {
      await join(team, personId)
    }

    return team
  })

  const put = (
    workspaceId: string,
    values: Partial<Pick<Workspace, "plan" | "planEndsOn" | "ownLimits">>
  ) =>
    database
      .update(workspaces)
      .set(values)
      .where(eq(workspaces.id, workspaceId))

  const start = (
    team: { id: string; abla: string },
    choice: PlanChoice = WHOLE,
    {
      actor = team.abla,
      plan = "capstone_pro",
      now = DAY,
    }: { actor?: string; plan?: string; now?: Date } = {}
  ) =>
    startPurchase({
      ctx: ctx(actor),
      input: { workspaceId: team.id, plan, choice },
      now,
    })

  const purchasesOf = (workspaceId: string) =>
    database
      .select()
      .from(closingPayments)
      .where(eq(closingPayments.workspaceId, workspaceId))
      .orderBy(asc(closingPayments.startedAt), asc(closingPayments.id))

  // Prefers the open purchase (neither settled nor ended), otherwise the one settled
  // last, otherwise the last one started.
  const purchaseOf = async (workspaceId: string) => {
    const rows = await purchasesOf(workspaceId)

    return (
      rows.find(({ settledAt, endedAt }) => !settledAt && !endedAt) ??
      rows
        .filter(({ settledAt }) => settledAt !== null)
        .toSorted(
          (one, other) =>
            one.settledAt!.getTime() - other.settledAt!.getTime() ||
            one.id.localeCompare(other.id)
        )
        .at(-1) ??
      rows.at(-1)!
    )
  }

  const change = async (
    team: { id: string; abla: string },
    choice: PlanChoice,
    {
      actor = team.abla,
      plan = "capstone_pro",
    }: { actor?: string; plan?: string } = {}
  ) =>
    changePurchase({
      ctx: ctx(actor),
      input: {
        plan,
        choice,
        workspaceId: team.id,
        purchaseId: (await purchaseOf(team.id)).id,
      },
      provider,
      now: DAY,
    })

  const pay = async (
    team: { id: string },
    actor: string,
    {
      what,
      shown,
      now = DAY,
    }: { what?: PayWhat; shown?: string; now?: Date } = {}
  ) =>
    payPurchase({
      ctx: ctx(actor),
      input: {
        what,
        shown,
        workspaceId: team.id,
        purchaseId: (await purchaseOf(team.id)).id,
      },
      provider,
      now,
    })

  // A page opened by this person, by its reference.
  async function open(
    team: { id: string },
    actor: string,
    how: Parameters<typeof pay>[2] = {}
  ) {
    await pay(team, actor, how)

    return provider.pages.at(-1)!.reference
  }

  const record = (reference: string, now = DAY) =>
    recordCharge({ database, provider, now }, reference)

  // Pays on a page and records it.
  async function settle(
    team: { id: string },
    actor: string,
    how: Parameters<typeof pay>[2] = {}
  ) {
    const reference = await open(team, actor, how)

    provider.pay(reference)
    await record(reference, how.now)

    return reference
  }

  const chargeOf = async (reference: string) =>
    (
      await database
        .select()
        .from(closingCharges)
        .where(eq(closingCharges.reference, reference))
    )[0]!

  const workspaceOf = async (workspaceId: string) =>
    (
      await database
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
    )[0]!

  const bell = (kind: "plan_started" | "closing_fee_asked") =>
    database.select().from(notifications).where(eq(notifications.kind, kind))

  const logOf = (
    workspaceId: string,
    action: "purchase_started" | "purchase_changed" | "plan_changed"
  ) =>
    database
      .select()
      .from(workspaceLog)
      .where(
        and(
          eq(workspaceLog.workspaceId, workspaceId),
          eq(workspaceLog.action, action)
        )
      )

  const read = (
    team: { id: string },
    actor: string,
    { now = DAY, reference }: { now?: Date; reference?: string } = {}
  ) =>
    readPlan({
      ctx: ctx(actor),
      input: { workspaceId: team.id, reference },
      now,
    })

  return {
    ...world,
    startProject: world.start,
    joinProject: world.join,
    begin: async () => {
      provider = createFakeProvider()

      return begin()
    },
    provider: () => provider,
    join,
    put,
    start,
    change,
    pay,
    open,
    record,
    settle,
    purchasesOf,
    purchaseOf,
    chargeOf,
    workspaceOf,
    bell,
    logOf,
    read,
  }
}
