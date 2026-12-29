import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { closingPayments, projects } from "@/db/schema"
import { whyNotCovered } from "@/lib/paid-design"
import { linkOf } from "@/server/linked/links"
import type { Project } from "@/server/projects/with-project"

import { hasLastPhase } from "./assert-owed"
import type { ProjectPayment } from "./payment-owner"
import { countedFor, paymentOf } from "./payment-rows"

const RESEARCH = "AC-RD"

// Whether this payment has paid for a linked design too. One that was refunded has ended.
const paysForDesign = (payment: ProjectPayment | undefined) =>
  payment?.bought === "research_with_design" && payment.settledHow === "paid"

// The project that uses the design a payment has paid for, if one does.
async function designUsing(database: Reader, paymentId: string) {
  const [user] = await database
    .select({ projectId: projects.id, code: projects.requestId })
    .from(closingPayments)
    .innerJoin(projects, eq(projects.id, closingPayments.projectId))
    .where(
      and(
        eq(closingPayments.coveredBy, paymentId),
        isNull(closingPayments.endedAt)
      )
    )

  return user
}

// Whether a research project has paid for one linked design, and which project uses it.
// Undefined for one that has not. It checks nobody's rights: the caller does.
export async function designPaidBy(
  database: Reader,
  research: Pick<Project, "id" | "serviceTrack">
): Promise<
  { usedBy: { projectId: string; code: string } | undefined } | undefined
> {
  if (research.serviceTrack !== RESEARCH) {
    return undefined
  }

  const paid = await paymentOf(database, research.id)

  return paid && paysForDesign(paid)
    ? { usedBy: await designUsing(database, paid.id) }
    : undefined
}

export type PaidDesign = {
  // The research project's, such as IGA-2026-021.
  requestId: string
  // The research project's payment, once there is one.
  paymentId?: string
  // Why this project cannot use it.
  refused?: string
}

// The design project that a research project has paid for, asked about a project that was
// started from it. Undefined for one that was started from no other project. The page
// asks it, and Use the paid design asks it again with both projects locked.
export async function paidDesignOf(
  database: Reader,
  project: Pick<Project, "id" | "serviceTrack">
): Promise<PaidDesign | undefined> {
  const link = await linkOf(database, project.id)

  if (!link) {
    return undefined
  }

  const [source] = await database
    .select()
    .from(projects)
    .where(eq(projects.id, link.sourceProjectId))

  const paid = await paymentOf(database, link.sourceProjectId)
  const own = await paymentOf(database, project.id)

  const user = paid && (await designUsing(database, paid.id))

  return {
    requestId: source!.requestId,
    paymentId: paid?.id,
    refused: whyNotCovered({
      isDesignOfResearch:
        source!.serviceTrack === RESEARCH && project.serviceTrack !== RESEARCH,
      isPaid: paysForDesign(paid),
      isPlaceFree: user === undefined,
      isLastPhaseOpen: await hasLastPhase(database, project),
      counted: own ? await countedFor(database, own.id) : 0,
    }),
  }
}

// The ID of the project whose payment covers this one, such as IGA-2026-021.
export async function coveredByOf(
  database: Reader,
  paymentId: string
): Promise<string | undefined> {
  const [payer] = await database
    .select({ requestId: projects.requestId })
    .from(closingPayments)
    .innerJoin(projects, eq(projects.id, closingPayments.projectId))
    .where(eq(closingPayments.id, paymentId))

  return payer?.requestId
}
