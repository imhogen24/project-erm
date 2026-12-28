import { createFakeTransport } from "@imhogen/engine/email"
import { eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import {
  closingCharges,
  closingPayments,
  closingRefunds,
  portfolios,
  projectDetails,
  projectPhases,
  projects,
  supervisorGroups,
  voucherUses,
} from "@/db/schema"
import { settleFee } from "@/server/closing-fee/settle-fee"
import { createClosingFeeWorld, PAID_AT } from "@/server/closing-fee/testing"
import { startPayment } from "@/server/closing-fee/start-payment"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { addStaff } from "@/server/staff/staff"
import { addGroup } from "@/server/supervisors/save-group"
import { applyVoucher } from "@/server/vouchers/apply-voucher"
import { createVoucher } from "@/server/vouchers/save-voucher"

import { refundCharge, refundFee, retryRefund } from "./make-refund"
import type { OpenedProjectPayment } from "@/lib/finance-payments"
import { listPayments, openPayment } from "./read-payments"

export const CODE = "K7QW4MZT9RXA"

export const REASON = "Paid twice by mistake"

// Every moment of a test after the last, as a charge's refunds are read in their order.
export const minutes = (count: number) =>
  new Date(PAID_AT.getTime() + count * 60_000)

// A team of three in its last phase, IMHOGEN's finance staff, and a department voucher.
export function createRefundWorld() {
  const world = createClosingFeeWorld()
  const { database, ctx } = world

  async function setUp() {
    const team = await world.begin()

    const finance = await world.addPerson("Efua Sackey", "finance@x.example")
    const second = await world.addPerson("Kojo Finance", "finance2@x.example")

    await addStaff(database, "finance@x.example", "Finance")
    await addStaff(database, "finance2@x.example", "Finance")

    // Mechanical is in the world already.
    async function department(name: "Mechanical" | "Agricultural") {
      const [listed] = await database
        .select()
        .from(supervisorGroups)
        .where(eq(supervisorGroups.department, name))

      return (
        listed ??
        (await addGroup({
          ctx: ctx(team.staff),
          input: {
            kind: "department",
            university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
            department: name,
            emailDomains: "other.example",
          },
        }))
      ).id
    }

    const mechanical = await department("Mechanical")

    await putIn(team.id, mechanical)

    return {
      ...team,
      finance,
      second,
      mechanical,
      agricultural: await department("Agricultural"),
    }
  }

  // The department a project picked in its form.
  const putIn = (projectId: string, groupId: string | null) =>
    database
      .update(projectDetails)
      .set({
        groupId,
        teamKind: groupId ? "university_course" : "independent",
      })
      .where(eq(projectDetails.projectId, projectId))

  const voucherFor = async (
    actor: string,
    groupId: string,
    { code = CODE, lastDay = "2027-08-31", now = PAID_AT } = {}
  ) =>
    (
      await createVoucher({
        ctx: ctx(actor),
        input: {
          groupId,
          lastDay,
          dialogId: randomUUID(),
          teams: "10",
          paymentReference: "BANK-1",
          paidOn: "2027-01-12",
        },
        now,
        makeCode: () => code,
      })
    ).id

  // As many other projects have used the voucher.
  async function useUp(voucherId: string, actor: string, count: number) {
    for (let place = 0; place < count; place += 1) {
      const name = `Other ${randomUUID().slice(0, 8)}`

      const [project] = await database
        .insert(projects)
        .values({ name, requestId: name, serviceTrack: "AC-PD" })
        .returning()

      const [payment] = await database
        .insert(closingPayments)
        .values({
          projectId: project!.id,
          bought: "project",
          amount: 20_000,
          startedBy: actor,
          startedAt: PAID_AT,
          settledAt: PAID_AT,
          settledHow: "voucher",
        })
        .returning()

      await database.insert(voucherUses).values({
        voucherId,
        projectId: project!.id,
        paymentId: payment!.id,
        usedBy: actor,
        usedAt: PAID_AT,
      })
    }
  }

  const use = (
    team: { id: string; kwaku: string },
    { code = CODE, actor = team.kwaku, now = PAID_AT } = {}
  ) =>
    applyVoucher({
      ctx: ctx(actor),
      input: { projectId: team.id, code },
      provider: world.provider(),
      now,
    })

  const start = (
    team: { id: string; kwaku: string },
    choice?: Parameters<typeof startPayment>[0]["input"]["choice"],
    now = PAID_AT
  ) =>
    startPayment({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, choice },
      now,
    })

  // The payment in force of a project.
  const paymentOf = async (projectId: string) =>
    (await world.paymentsOf(projectId)).find(({ endedAt }) => !endedAt)!

  // Money that arrived, as recordCharge leaves it. It settles the fee when it was the
  // last of it.
  async function arrive(
    team: { id: string },
    personId: string,
    counted: number,
    tooMuch = 0,
    at = PAID_AT
  ) {
    const payment = await paymentOf(team.id)

    const [charge] = await database
      .insert(closingCharges)
      .values({
        personId,
        counted,
        tooMuch,
        paymentId: payment.id,
        amount: counted + tooMuch,
        reference: `acf-${randomUUID()}`,
        state: "paid",
        currency: "GHS",
        method: "mobile_money",
        createdAt: at,
        paidAt: at,
        recordedAt: at,
      })
      .returning()

    const sum = (
      await database
        .select()
        .from(closingCharges)
        .where(eq(closingCharges.paymentId, payment.id))
    ).reduce((all, each) => all + (each.counted ?? 0) - each.countedBack, 0)

    if (sum === payment.amount) {
      const project = await world.projectOf(team.id)

      await database.transaction((transaction) =>
        settleFee(transaction, {
          project,
          paymentId: payment.id,
          how: "paid",
          actor: personId,
          now: at,
        })
      )
    }

    return charge!
  }

  const refundsOf = (chargeId: string) =>
    database
      .select()
      .from(closingRefunds)
      .where(eq(closingRefunds.chargeId, chargeId))
      .orderBy(closingRefunds.createdAt)

  type How = {
    now?: Date
    reason?: string
    provider?: ReturnType<typeof world.provider>
  }

  const mail = createFakeTransport

  const refund = (
    actor: string,
    chargeId: string,
    {
      now = minutes(1),
      reason = REASON,
      provider = world.provider(),
    }: How = {},
    transport = mail()
  ) =>
    refundCharge({
      ctx: { ...ctx(actor), transport },
      input: { chargeId, reason },
      provider,
      now,
    })

  const refundWhole = (
    actor: string,
    paymentId: string,
    {
      now = minutes(1),
      reason = REASON,
      provider = world.provider(),
    }: How = {},
    transport = mail()
  ) =>
    refundFee({
      ctx: { ...ctx(actor), transport },
      input: { paymentId, reason },
      provider,
      now,
    })

  const retry = (actor: string, refundId: string, now = minutes(30)) =>
    retryRefund({
      ctx: { ...ctx(actor), transport: mail() },
      input: { refundId },
      provider: world.provider(),
      now,
    })

  const share = (team: { id: string; kwaku: string }) =>
    sharePortfolio({ ctx: ctx(team.kwaku), input: { projectId: team.id } })

  const sharedAt = async (projectId: string) =>
    (
      await database
        .select({ at: portfolios.sharedAt })
        .from(portfolios)
        .where(eq(portfolios.projectId, projectId))
    )[0]?.at

  // Another project of the same leader, whose last phase is open.
  async function another(
    team: { kwaku: string; workspace: string },
    title: string
  ) {
    await world.setWorkspace(team.workspace, { plan: "studio_ai" })

    const id = await world.startProject(team, { title })

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    await database
      .insert(projectPhases)
      .values({ projectId: id, workbook: "02G", openedAt: PAID_AT })

    return { id, kwaku: team.kwaku }
  }

  const list = (actor: string, state = "all", search = "") =>
    listPayments({
      ctx: ctx(actor),
      // SAFETY: the tests name only filters there are.
      input: { search, state } as Parameters<typeof listPayments>[0]["input"],
    })

  const rowOf = async (actor: string, projectId: string) =>
    (await list(actor)).find((row) => row.projectId === projectId)

  // SAFETY: this helper is only called with project IDs from createClosingFeeWorld.
  const openAs = (actor: string, projectId: string) =>
    openPayment({
      ctx: ctx(actor),
      input: { projectId },
    }) as Promise<OpenedProjectPayment>

  return {
    ...world,
    setUp,
    putIn,
    voucherFor,
    useUp,
    use,
    start,
    paymentOf,
    arrive,
    refundsOf,
    refund,
    refundWhole,
    retry,
    share,
    sharedAt,
    another,
    list,
    rowOf,
    openAs,
  }
}
