import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, eq, sql } from "drizzle-orm"

import { phaseReleases, phaseSignatures, projectPhases } from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"

import { releaseField, signatureField, signatureValue } from "./signature-audit"

type InProject = { transaction: Transaction; actor: string; projectId: string }

// Moves a phase the caller holds to another state, with a line in the audit log.
export async function movePhase(
  { transaction, actor, projectId }: InProject,
  {
    workbook,
    from,
    to,
    now,
    reason,
    version,
  }: {
    workbook: Workbook
    from: PhaseState
    to: PhaseState
    now: Date
    reason?: string
    // The number it is approved as, once it was changed.
    version?: number
  }
): Promise<void> {
  await transaction
    .update(projectPhases)
    .set({
      state: to,
      ...(to === "approved" ? { approvedAt: now } : undefined),
      version,
    })
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )
  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "transitioned", reason },
    [{ field: `phase.${workbook}`, oldValue: from, newValue: to }]
  )
}

// Opens a phase of a project, inside the caller's transaction. One that is there
// already is left as it is. The caller has the project locked.
export async function openPhase(
  { transaction, actor, projectId }: InProject,
  { workbook, now }: { workbook: Workbook; now: Date }
): Promise<void> {
  const opened = await transaction
    .insert(projectPhases)
    .values({ projectId, workbook, openedAt: now })
    .onConflictDoNothing()
    .returning({ state: projectPhases.state })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated" },
    opened.map(({ state }) => ({
      field: `phase.${workbook}`,
      oldValue: null,
      newValue: state,
    }))
  )
}

// Puts every row of a phase's release list back on No: the documents must be
// checked again once the work behind them may change.
export async function clearReleases(
  { transaction, actor, projectId }: InProject,
  { workbook, now }: { workbook: Workbook; now: Date }
): Promise<void> {
  const cleared = await transaction
    .update(phaseReleases)
    .set({
      isChecked: false,
      changedBy: actor,
      changedAt: now,
      revision: sql`${phaseReleases.revision} + 1`,
    })
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, workbook),
        eq(phaseReleases.isChecked, true)
      )
    )
    .returning({ item: phaseReleases.item })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated" },
    cleared.map(({ item }) => ({
      field: releaseField(workbook, item),
      oldValue: true,
      newValue: false,
    }))
  )
}

// Ends what was signed and ticked in the project's phases, with an audit line for
// each signature. Only before the first submission, which nothing was signed for
// yet.
async function endSigning(
  { transaction, actor, projectId }: InProject,
  reason: string
) {
  const signed = await transaction
    .delete(phaseSignatures)
    .where(eq(phaseSignatures.projectId, projectId))
    .returning()

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", reason },
    signed.map((signature) => ({
      field: signatureField(signature),
      oldValue: signatureValue(signature),
      newValue: null,
    }))
  )
  await transaction
    .delete(phaseReleases)
    .where(eq(phaseReleases.projectId, projectId))
}

// Takes the project's phases away, when the team changes the route before the
// first one was submitted, and with them every signature and tick on a release
// list. Their drafts stay, and are there again once the same phase opens. The
// caller has the project locked.
export async function takeAwayPhases(
  { transaction, actor, projectId }: InProject,
  reason: string
): Promise<void> {
  // Held first, so nobody saves a screen of a phase that is going.
  await transaction
    .select({ workbook: projectPhases.workbook })
    .from(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .for("update")
  await endSigning({ transaction, actor, projectId }, reason)

  const taken = await transaction
    .delete(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .returning({
      workbook: projectPhases.workbook,
      state: projectPhases.state,
    })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", reason },
    taken.map(({ workbook, state }) => ({
      field: `phase.${workbook}`,
      oldValue: state,
      newValue: null,
    }))
  )
}
