import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { phaseSubmissions, projectLimits } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { SigningRole } from "@/lib/phase-signers"
import { firstWorkbook } from "@/lib/project-routes"
import { workingDaysWaited } from "@/lib/working-days"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { changeLimit } from "@/server/limits/change-limit"
import { approvePhase, openThesisOnly } from "@/server/phases/decide-phase"
import { explainTest } from "@/server/phases/explain-test"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"

import {
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
} from "./seed-data"
import { startScreens } from "./seed-reviews"
import { fillScreens } from "./seed-screens"
import type { IdOf } from "./seed-supervisors"

export const at9 = (day: string) => new Date(`${day}T09:00:00Z`)

export const daysSince = (day: string) =>
  workingDaysWaited(at9(day), new Date())

export type HandedPhase = {
  workbook: Workbook
  roles: SigningRole[]
  records: Parameters<typeof fillScreens>[1]["records"]
  // The days it was submitted and decided.
  submitted: string
  decided: string
  // With a failed test, it is approved for the thesis only.
  failed?: { testId: string; why: string; next: string; reason: string }
}

export const phaseStateOf = async (
  database: Database,
  projectId: string,
  workbook: Workbook
) =>
  (await phasesOf(database, projectId)).find(
    (phase) => phase.workbook === workbook
  )?.state

export const phaseSubmissionsOf = (
  database: Database,
  projectId: string,
  workbook: Workbook
) =>
  database
    .select({ id: phaseSubmissions.id })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, workbook)
      )
    )

// Sets the product design limits of IGA-2026-008 before P1 is submitted, leaving
// any limit already set alone.
export async function setProductLimits(
  database: Database,
  lecturer: ActionContext,
  projectId: string,
  now: Date,
  extra: readonly { limit: string; value: string; reason: string }[] = []
): Promise<void> {
  const set = await database
    .select({ limit: projectLimits.limit })
    .from(projectLimits)
    .where(eq(projectLimits.projectId, projectId))

  for (const { limit, value, reason } of [...limitsSetBy(mensahBonsu), ...extra]) {
    if (!set.some((each) => each.limit === limit)) {
      await changeLimit({
        ctx: lecturer,
        input: { projectId, limit, value, reason },
        now,
      })
    }
  }
}

// Fills a phase in, signs it and submits it, then decides it through the app's
// own steps. Answers whether the phase is now approved.
export async function handPhase(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    requestId,
    team,
    signerFor = () => team,
    lecturer,
    handed: { workbook, roles, records, submitted, decided, failed },
  }: {
    projectId: string
    requestId: string
    team: ActionContext
    signerFor?: (role: SigningRole) => ActionContext
    lecturer: ActionContext
    handed: HandedPhase
  }
): Promise<boolean> {
  const at = { projectId, workbook }
  const now = at9(submitted)

  if (
    (await phaseStateOf(database, projectId, workbook)) === "open" &&
    (await phaseSubmissionsOf(database, projectId, workbook)).length === 0
  ) {
    await fillScreens(database, { projectId, requestId, records }, idOf)
    await startScreens(database, at, daysSince(submitted), new Date())

    const view = () => readPhase({ ctx: team, input: at, now })

    for (const { id: item, isChecked } of (await view()).releases) {
      if (!isChecked) {
        await tickRelease({
          ctx: team,
          input: { ...at, item, isChecked: true },
          now,
        })
      }
    }

    if (failed) {
      const { testId, why, next } = failed

      await explainTest({
        ctx: team,
        input: { ...at, testId, why, next },
        now,
      })
    }

    for (const role of roles) {
      const { version, signOffs, isComplete } = await view()

      // Someone changed an answer or a limit by hand.
      if (!isComplete && !failed) {
        return false
      }

      if (signOffs.some(({ key, date }) => key === role && !date)) {
        await signPhase({
          ctx: signerFor(role),
          input: { ...at, role, version, comment: "" },
          now,
        })
      }
    }

    await submitPhase({
      ctx: team,
      input: { ...at, asksThesisOnly: failed !== undefined },
      now,
    })
  }

  const { waitingId } = await readPhase({ ctx: lecturer, input: at })

  // Only the submission the seed made. A later one is someone's own.
  if (
    waitingId &&
    (await phaseSubmissionsOf(database, projectId, workbook)).length === 1
  ) {
    const deciding = {
      ctx: lecturer,
      input: { ...at, submissionId: waitingId },
      now: at9(decided),
    }

    await (failed
      ? openThesisOnly({
          ...deciding,
          input: { ...deciding.input, usedUp: [], reason: failed.reason },
        })
      : approvePhase(deciding))
  }

  return (await phaseStateOf(database, projectId, workbook)) === "approved"
}

// Sets IGA-2026-008's limits and brings P1 and P2 of a product design project
// through the app's own steps. Shared by the thesis sample and the final-approval
// samples.
export async function seedFirstTwoProductPhases(
  database: Database,
  idOf: IdOf,
  {
    projectId,
    requestId,
    leader,
    team,
    lecturer,
  }: {
    projectId: string
    requestId: string
    leader: SeedPerson
    team: ActionContext
    lecturer: ActionContext
  }
): Promise<boolean> {
  const first: HandedPhase = {
    workbook: "02A",
    roles: ["PL", "DE", "AN"],
    records: firstPhase(leader, leader),
    submitted: "2026-09-30",
    decided: "2026-10-01",
  }

  const second: HandedPhase = {
    workbook: "02B",
    roles: ["PL", "DE", "AN"],
    // With every risk settled, so the phase can be submitted.
    records: secondPhase(leader, sampleChoiceSettled),
    submitted: "2026-10-15",
    decided: "2026-10-16",
  }

  if (
    (await phaseSubmissionsOf(database, projectId, firstWorkbook("AC-PD")))
      .length === 0
  ) {
    await setProductLimits(database, lecturer, projectId, at9(first.submitted))
  }

  return (
    (await handPhase(database, idOf, {
      projectId,
      requestId,
      team,
      lecturer,
      handed: first,
    })) &&
    (await handPhase(database, idOf, {
      projectId,
      requestId,
      team,
      lecturer,
      handed: second,
    }))
  )
}
