import { eq } from "drizzle-orm"

import {
  closingCharges,
  closingPayments,
  projectDetails,
  projectPhases,
  projects,
} from "@/db/schema"
import type { ClosingChoice, PayWhat } from "@/lib/closing-choice"
import { createFakeProvider } from "@/server/payments/fake"
import { createPortfolioWorld } from "@/server/portfolio/testing"

import { payFee } from "./pay-fee"
import { recordCharge } from "./record-charge"
import { startPayment } from "./start-payment"

export const PAID_AT = new Date("2027-04-24T10:00:00Z")

// Projects on Academy Free whose last phase waits for its final approval, with a payment
// provider the test speaks for. Kwaku leads, Esi and Abena are on the team, and the
// lecturer supervises.
export function createClosingFeeWorld() {
  const world = createPortfolioWorld()
  const { database, ctx } = world
  let provider = createFakeProvider()

  const start = (
    team: { id: string; kwaku: string },
    actor = team.kwaku,
    choice?: ClosingChoice
  ) => startPayment({ ctx: ctx(actor), input: { projectId: team.id, choice } })

  const pay = (
    team: { id: string },
    actor: string,
    now = PAID_AT,
    what?: PayWhat
  ) =>
    payFee({
      ctx: ctx(actor),
      input: { projectId: team.id, what },
      provider,
      now,
    })

  const record = (reference: string, now = PAID_AT) =>
    recordCharge({ database, provider, now }, reference)

  // A page opened by this person, by its reference.
  async function open(
    team: { id: string },
    actor: string,
    now = PAID_AT,
    what?: PayWhat
  ) {
    await pay(team, actor, now, what)

    return provider.pages.at(-1)!.reference
  }

  async function begin(): Promise<
    Awaited<ReturnType<typeof world.almostFinished>>
  > {
    provider = createFakeProvider()

    return world.almostFinished()
  }

  async function begun() {
    const team = await begin()

    await start(team)

    return team
  }

  const chargeOf = async (reference: string) =>
    (
      await database
        .select()
        .from(closingCharges)
        .where(eq(closingCharges.reference, reference))
    )[0]!

  const projectOf = async (projectId: string) =>
    (
      await database.select().from(projects).where(eq(projects.id, projectId))
    )[0]!

  const paymentsOf = (projectId: string) =>
    database
      .select()
      .from(closingPayments)
      .where(eq(closingPayments.projectId, projectId))

  const unlockedAt = async (projectId: string) =>
    (
      await database
        .select({ at: projectDetails.cleanCopyUnlockedAt })
        .from(projectDetails)
        .where(eq(projectDetails.projectId, projectId))
    )[0]!.at

  // Another project that the same leader starts in the same workspace.
  const startProject = (
    team: { kwaku: string; workspace: string },
    form: Parameters<typeof world.start>[2]
  ) => world.start(team.kwaku, team.workspace, form)

  // The last phase of research.
  const openThesis = ({ id }: { id: string }) =>
    database
      .insert(projectPhases)
      .values({ projectId: id, workbook: "04H", openedAt: PAID_AT })

  return {
    ...world,
    startProject,
    openThesis,
    provider: () => provider,
    // Its first phase is approved, and the last has not opened.
    early: world.begin,
    begin,
    begun,
    start,
    pay,
    open,
    record,
    chargeOf,
    projectOf,
    paymentsOf,
    unlockedAt,
  }
}
