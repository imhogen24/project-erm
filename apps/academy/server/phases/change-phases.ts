import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull, sql } from "drizzle-orm"

import {
  phaseReleases,
  phaseSignatures,
  phaseTestExplanations,
  testPlanReviews,
  projectPhases,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { clearPlanWaiting } from "@/server/test-plan/tell-plan"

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
    // When it was approved, for one that moves there.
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

// Opens a phase of a project, inside the caller's transaction. One that was skipped
// opens again with its drafts as they were; any other that is there already is left
// as it is. The caller has the project locked.
export async function openPhase(
  { transaction, actor, projectId }: InProject,
  { workbook, now }: { workbook: Workbook; now: Date }
): Promise<void> {
  const [skipped] = await transaction
    .update(projectPhases)
    .set({ state: "open", openedAt: now })
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook),
        eq(projectPhases.state, "skipped")
      )
    )
    .returning({ state: projectPhases.state })

  if (skipped) {
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "transitioned" },
      [
        {
          field: `phase.${workbook}`,
          oldValue: "skipped",
          newValue: skipped.state,
        },
      ]
    )

    return
  }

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

// Puts every row of a phase's release list on Yes again, as it was when the version
// that is put back was approved.
export async function putReleasesBack(
  { transaction, actor, projectId }: InProject,
  { workbook, now, reason }: { workbook: Workbook; now: Date; reason: string }
): Promise<void> {
  const items = gateOf(workbook).releases.map(({ id }) => id)

  if (items.length === 0) {
    return
  }

  const changed = { isChecked: true, changedBy: actor, changedAt: now }

  const checked = await transaction
    .insert(phaseReleases)
    .values(items.map((item) => ({ projectId, workbook, item, ...changed })))
    .onConflictDoUpdate({
      target: [
        phaseReleases.projectId,
        phaseReleases.workbook,
        phaseReleases.item,
      ],
      set: { ...changed, revision: sql`${phaseReleases.revision} + 1` },
      setWhere: eq(phaseReleases.isChecked, false),
    })
    .returning({ item: phaseReleases.item })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", reason },
    checked.map(({ item }) => ({
      field: releaseField(workbook, item),
      oldValue: false,
      newValue: true,
    }))
  )
}

// Ends the signatures that went with no submission yet, of one phase or of all, with
// an audit line for each.
export async function dropSignatures(
  { transaction, actor, projectId }: InProject,
  { workbook, reason }: { workbook?: Workbook; reason: string }
): Promise<void> {
  const signed = await transaction
    .delete(phaseSignatures)
    .where(
      and(
        eq(phaseSignatures.projectId, projectId),
        workbook && eq(phaseSignatures.workbook, workbook),
        isNull(phaseSignatures.submissionId)
      )
    )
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
}

// Takes the project's phases away, when the team changes the route before the
// first one was submitted, and with them every signature, every tick on a release
// list and every text about a failed test. Their drafts stay, and are there again once the same phase opens. The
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
  // Nothing was submitted yet, so no signature went with a submission.
  await dropSignatures({ transaction, actor, projectId }, { reason })
  await transaction
    .delete(phaseReleases)
    .where(eq(phaseReleases.projectId, projectId))
  await transaction
    .delete(phaseTestExplanations)
    .where(eq(phaseTestExplanations.projectId, projectId))
  await transaction
    .delete(testPlanReviews)
    .where(eq(testPlanReviews.projectId, projectId))
  await clearPlanWaiting(transaction, projectId)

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
