import type { Transaction } from "@imhogen/engine/audit"
import { and, desc, eq, isNull } from "drizzle-orm"

import {
  phaseSubmissions,
  projectPhases,
  type PhaseSubmission,
  type ProjectPhase,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import type { InProject } from "@/server/projects/with-project"

import { alreadySubmitted, notOnTheTeam, phaseIsShut } from "./phase-errors"
import { whyShut } from "./why-shut"

export type HeldPhase = { phase: Phase; stored: ProjectPhase }

// Holds a phase of the project's route until the transaction ends. The caller has
// the project locked. Saving a screen waits for it, and is refused if the phase
// was submitted meanwhile (writeRefusal). Nothing is ever done in a skipped phase.
export async function holdPhase(
  { transaction, project }: InProject,
  workbook: string
): Promise<HeldPhase> {
  const phase = phaseOfRoute(project.serviceTrack, workbook)

  if (!phase) {
    throw projectNotFound()
  }

  const [stored] = await transaction
    .select()
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, project.id),
        eq(projectPhases.workbook, phase.workbook)
      )
    )
    .for("update")

  if (!stored || stored.state === "skipped") {
    throw phaseIsShut(
      await whyShut(
        transaction,
        { projectId: project.id, workbook: phase.workbook },
        stored
      )
    )
  }

  return { phase, stored }
}

// The same for what only the students do, and only while the phase is open.
export async function holdOpenPhase(
  inside: InProject,
  workbook: string
): Promise<HeldPhase> {
  if (!inside.roles.some(isStudentRole)) {
    throw notOnTheTeam()
  }

  const held = await holdPhase(inside, workbook)

  if (held.stored.state !== "open") {
    throw alreadySubmitted()
  }

  return held
}

// The submission that waits for a decision, if there is one.
export async function waitingSubmission(
  transaction: Transaction,
  { projectId, workbook }: { projectId: string; workbook: Workbook }
): Promise<PhaseSubmission | undefined> {
  const [waiting] = await transaction
    .select()
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, workbook),
        isNull(phaseSubmissions.decision)
      )
    )
    .orderBy(desc(phaseSubmissions.submittedAt))
    .limit(1)

  return waiting
}
