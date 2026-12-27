import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { and, eq, isNull } from "drizzle-orm"

import { phaseReleases, phaseSignatures } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { signFields, type SignFields } from "@/lib/phase-fields"
import { projectNotFound } from "@/server/projects/project-errors"
import { targetDateOf } from "@/server/projects/calendar-rows"
import { changeProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { holdOpenPhase, holdPhase } from "./hold-phase"
import {
  alreadySubmitted,
  cannotSign,
  notTheSigner,
  screensNotReady,
  signedAlready,
  workChanged,
} from "./phase-errors"
import { isFor, signaturesOf, signersOf } from "./phase-signatures"
import { whyNoPass, workOf } from "./phase-work"
import { releaseField, signatureField, signatureValue } from "./signature-audit"

// Answers one row of a phase's release list, Yes or No. Any student on the
// project, while the phase is open. The same answer again changes nothing.
export async function tickRelease({
  ctx,
  input: { projectId, workbook, item, isChecked },
  now = new Date(),
}: {
  ctx: ActionContext
  input: {
    projectId: string
    workbook: string
    item: string
    isChecked: boolean
  }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside
    const { phase } = await holdOpenPhase(inside, workbook)

    if (!gateOf(phase.workbook).releases.some(({ id }) => id === item)) {
      throw projectNotFound()
    }

    const row = { projectId, workbook: phase.workbook, item }

    const [before] = await transaction
      .select()
      .from(phaseReleases)
      .where(
        and(
          eq(phaseReleases.projectId, projectId),
          eq(phaseReleases.workbook, phase.workbook),
          eq(phaseReleases.item, item)
        )
      )

    if ((before?.isChecked ?? false) === isChecked) {
      return
    }

    const set = {
      isChecked,
      changedBy: actor,
      changedAt: now,
      revision: (before?.revision ?? 0) + 1,
    }

    await transaction
      .insert(phaseReleases)
      .values({ ...row, ...set })
      .onConflictDoUpdate({
        target: [
          phaseReleases.projectId,
          phaseReleases.workbook,
          phaseReleases.item,
        ],
        set,
      })
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated" },
      [
        {
          field: releaseField(phase.workbook, item),
          oldValue: !isChecked,
          newValue: isChecked,
        },
      ]
    )
  })
}

// Signs a phase for one role, which the actor must hold. `version` is the work as
// the page showed it: nobody signs what they have not seen. It replaces a
// signature on the same row that no longer counts. The phase must be ready for a full
// pass, or for a thesis-only pass with its failed tests.
export async function signPhase({
  ctx,
  input: { projectId, workbook, role, version, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: SignFields & {
    projectId: string
    workbook: string
    role: string
    version: string
  }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const { phase, stored } = await holdPhase(inside, workbook)
    const roles = signersOf(phase.workbook).find((row) => isFor(row, role))

    if (!roles) {
      throw projectNotFound()
    }

    const signsAs = roles.find(
      (each) => each === role && inside.roles.includes(each)
    )

    if (!signsAs) {
      throw notTheSigner(roles)
    }

    if (stored.state !== "open") {
      throw alreadySubmitted()
    }

    const parsed = signFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const work = await workOf(
      transaction,
      {
        projectId,
        track: project.serviceTrack,
        workbook: phase.workbook,
      },
      { hold: true }
    )

    if (work.screens.length === 0) {
      throw screensNotReady()
    }

    if (work.version !== version) {
      throw workChanged()
    }

    if (
      !work.isComplete &&
      whyNoPass(
        phase.workbook,
        work,
        await targetDateOf(transaction, projectId, phase.number),
        now
      )
    ) {
      throw cannotSign()
    }

    const before = (
      await signaturesOf(transaction, {
        projectId,
        workbook: phase.workbook,
      })
    ).find((each) => isFor(roles, each.role))

    if (before?.version === version) {
      throw signedAlready()
    }

    if (before) {
      await transaction
        .delete(phaseSignatures)
        .where(
          and(
            eq(phaseSignatures.id, before.id),
            isNull(phaseSignatures.submissionId)
          )
        )
    }

    const signature = {
      projectId,
      workbook: phase.workbook,
      role: signsAs,
      personId: actor,
      signedAt: now,
      comment: parsed.data.comment || null,
      version,
    }

    await transaction.insert(phaseSignatures).values(signature)
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated" },
      [
        {
          field: signatureField(signature),
          oldValue: before ? signatureValue(before) : null,
          newValue: signatureValue(signature),
        },
      ]
    )
  })
}
