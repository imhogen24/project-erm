import type { ActionContext } from "@imhogen/engine/context"
import { unsafeSubmitGroupIn } from "@imhogen/engine/records/record-group"
import { and, eq, inArray, isNull } from "drizzle-orm"

import { phaseSignatures, phaseSubmissions, projectDetails } from "@/db/schema"
import { lapseScreenChecks } from "@/server/ai-check/lapse"
import { sendQueued } from "@/server/email/queued-email"
import { targetDateOf } from "@/server/projects/calendar-rows"
import { supervisorOn } from "@/server/projects/project-people"
import { changeProject } from "@/server/projects/with-project"
import { holdConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { movePhase } from "./change-phases"
import { holdOpenPhase } from "./hold-phase"
import {
  cannotSubmit,
  noSupervisor,
  passRefused,
  roleIsVacant,
  screensNotReady,
} from "./phase-errors"
import { rowsOf, signaturesOf, signingHolders } from "./phase-signatures"
import { optionalScreensOf, whyNoPass, workOf } from "./phase-work"
import { assertNotHeld } from "./read-changes"
import { tellSubmitted } from "./tell-review"
import { whyNoSupervisor } from "./why-no-supervisor"

// Submits a whole phase to the supervisor, on any student's word. Everything it
// needs is worked out again here, whatever the page said. Its records are all
// submitted or none is, and the signatures and the check results are kept with
// this submission. With `asksThesisOnly` it asks for a thesis-only pass while tests
// still fail, which are kept with it too.
export async function submitPhase({
  ctx,
  input: { projectId, workbook, asksThesisOnly = false },
  now: givenNow,
}: {
  ctx: ActionContext
  input: { projectId: string; workbook: string; asksThesisOnly?: boolean }
  now?: Date
}): Promise<void> {
  const emails = await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project, details } = inside
    // Taken once the project is held, as an approval does (decide-phase.ts).
    const now = givenNow ?? new Date()
    const supervisor = await supervisorOn(transaction, projectId)

    // Before the phase, as every change locks the request first.
    const isConfirmed =
      supervisor !== undefined &&
      (await holdConfirmedSupervisor(transaction, {
        projectId,
        personId: supervisor.id,
      }))

    const { phase, stored } = await holdOpenPhase(inside, workbook)
    const at = { projectId, workbook: phase.workbook }

    await assertNotHeld(transaction, project, phase.workbook, "submit")

    const work = await workOf(
      transaction,
      { ...at, track: project.serviceTrack },
      { hold: true }
    )

    const noPass = asksThesisOnly
      ? whyNoPass(
          phase.workbook,
          work,
          await targetDateOf(transaction, projectId, phase.number),
          now
        )
      : undefined

    if (noPass) {
      throw passRefused(noPass)
    }

    if (work.screens.length === 0) {
      throw screensNotReady()
    }

    if (!asksThesisOnly && !work.isComplete) {
      throw cannotSubmit()
    }

    const rows = rowsOf(phase.workbook, {
      holders: await signingHolders(transaction, projectId),
      signatures: await signaturesOf(transaction, at),
      counts: ({ version }) => version === work.version,
    })

    const vacant = rows.find(({ holders }) => holders.length === 0)

    if (vacant) {
      throw roleIsVacant(vacant.roles)
    }

    if (rows.some(({ signed }) => !signed?.counts)) {
      throw cannotSubmit()
    }

    if (!supervisor || !isConfirmed) {
      throw noSupervisor(await whyNoSupervisor(transaction, projectId))
    }

    const [submission] = await transaction
      .insert(phaseSubmissions)
      .values({
        ...at,
        submittedBy: actor,
        submittedAt: now,
        checkResults: work.checks,
        limitValues: work.limits,
        ...(asksThesisOnly && { asksThesisOnly, failedTests: work.tests }),
      })
      .returning()

    await transaction
      .update(phaseSignatures)
      .set({ submissionId: submission!.id })
      .where(
        and(
          inArray(
            phaseSignatures.id,
            rows.flatMap(({ signed }) => signed?.id ?? [])
          ),
          isNull(phaseSignatures.submissionId)
        )
      )
    await unsafeSubmitGroupIn({
      ctx: { transaction, actor },
      input: {
        projectId,
        recordIds: work.screens.flatMap(({ recordId }) => recordId ?? []),
      },
      now,
    })
    await lapseScreenChecks(
      { transaction, actor, projectId },
      {
        toolIds: [
          ...work.screens.map(({ toolId }) => toolId),
          ...optionalScreensOf({
            track: project.serviceTrack,
            workbook: phase.workbook,
          }),
        ],
        now,
      }
    )
    await movePhase(
      { transaction, actor, projectId },
      {
        workbook: phase.workbook,
        from: stored.state,
        to: "in_review",
        now,
      }
    )

    if (!details.firstPhaseSubmittedAt) {
      await transaction
        .update(projectDetails)
        .set({ firstPhaseSubmittedAt: now })
        .where(eq(projectDetails.projectId, projectId))
    }

    return tellSubmitted(inside, { phase, submission: submission!, supervisor })
  })

  await sendQueued(ctx, emails)
}
