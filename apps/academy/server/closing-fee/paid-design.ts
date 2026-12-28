import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, isNull } from "drizzle-orm"

import { closingPayments, projects } from "@/db/schema"
import { whyNotCovered } from "@/lib/paid-design"
import { linkOf } from "@/server/linked/links"
import type { Project } from "@/server/projects/with-project"

import { hasLastPhase } from "./assert-owed"
import { countedFor, paymentOf } from "./payment-rows"

const RESEARCH = "AC-RD"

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

  const users = paid
    ? await database
        .select({ id: closingPayments.id })
        .from(closingPayments)
        .where(
          and(
            eq(closingPayments.coveredBy, paid.id),
            isNull(closingPayments.endedAt)
          )
        )
    : []

  return {
    requestId: source!.requestId,
    paymentId: paid?.id,
    refused: whyNotCovered({
      isDesignOfResearch:
        source!.serviceTrack === RESEARCH && project.serviceTrack !== RESEARCH,
      isPaid:
        paid?.bought === "research_with_design" && paid.settledHow === "paid",
      isPlaceFree: users.length === 0,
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
