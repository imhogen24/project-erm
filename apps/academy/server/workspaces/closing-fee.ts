import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, isNull } from "drizzle-orm"

import {
  phaseSubmissions,
  projectDetails,
  projectPhases,
  projects,
  workspaces,
} from "@/db/schema"
import { closingFeeDecision, type ClosingFeeDecision } from "@/lib/plan-ending"
import { dayOf } from "@/lib/project-calendar"
import { routes } from "@/lib/project-routes"
import { canTakePayments } from "@/server/payments/payment-mode"

// The closing fee check before the final approval. The fee is asked for only while this
// is on and payments can be taken (server/payments/payment-mode.ts), so no team is held
// by a fee it cannot pay. It is not an environment variable: the key is.
export const CLOSING_FEE_CHECK_ON = true

export type ClosingFeeAnswer =
  | "not_asked"
  | "settled"
  | "nothing_owed"
  | "owed"

// Whether the project owes a closing fee right now, and which plan covers it when one
// does. The final approval, the page Closing fee, the note on the last phase and the
// recording of money all ask this one function.
export async function closingFeeStatus(
  database: Reader,
  projectId: string,
  { now = new Date() }: { now?: Date } = {}
): Promise<ClosingFeeDecision> {
  const [project] = await database
    .select({
      serviceTrack: projects.serviceTrack,
      unlockedAt: projectDetails.cleanCopyUnlockedAt,
      plan: workspaces.plan,
      planEndsOn: workspaces.planEndsOn,
      ownLimits: workspaces.ownLimits,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .innerJoin(workspaces, eq(workspaces.id, projectDetails.workspaceId))
    .where(eq(projects.id, projectId))

  if (!project) {
    return { answer: "owed" }
  }

  if (project.unlockedAt) {
    return { answer: "settled" }
  }

  const lastWorkbook = routes[project.serviceTrack].phases.at(-1)!.workbook

  const [lastPhase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, lastWorkbook)
      )
    )

  let lastPhaseSubmittedOn: string | null = null

  if (lastPhase?.state === "in_review") {
    const [waiting] = await database
      .select({ submittedAt: phaseSubmissions.submittedAt })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, projectId),
          eq(phaseSubmissions.workbook, lastWorkbook),
          isNull(phaseSubmissions.decision)
        )
      )
      .orderBy(desc(phaseSubmissions.submittedAt), desc(phaseSubmissions.id))
      .limit(1)

    if (waiting) {
      lastPhaseSubmittedOn = dayOf(waiting.submittedAt)
    }
  }

  return closingFeeDecision({
    unlocked: false,
    workspace: {
      plan: project.plan,
      planEndsOn: project.planEndsOn,
      ownLimits: project.ownLimits,
    },
    today: dayOf(now),
    lastPhaseSubmittedOn,
  })
}

// Whether the closing fee holds back the final approval of this project. The
// rules are checked in order, and the first that fits counts. Never depends on
// who asks.
export async function closingFeeOf(
  database: Reader,
  projectId: string,
  {
    checkOn = CLOSING_FEE_CHECK_ON,
    now = new Date(),
  }: { checkOn?: boolean; now?: Date } = {}
): Promise<ClosingFeeAnswer> {
  if (!checkOn || !canTakePayments()) {
    return "not_asked"
  }

  return (await closingFeeStatus(database, projectId, { now })).answer
}
