import type { Transaction } from "@imhogen/engine/audit"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { and, desc, eq, max } from "drizzle-orm"

import {
  phaseSubmissions,
  phaseVersionRecords,
  phaseVersions,
  type ProjectPhase,
} from "@/db/schema"
import { changeMessages } from "@/lib/phase-changes"

import { changeRefused } from "./phase-errors"

type PhaseOf = Pick<ProjectPhase, "projectId" | "workbook">

// Keeps the approved work of a phase before it is opened for a change, and returns
// the kept version's id. The caller holds the phase and its records, all locked.
// A number is kept once: a version that came back in force is there already, and
// nothing of a locked phase changed since.
export async function keepVersion(
  transaction: Transaction,
  { projectId, workbook, version }: ProjectPhase,
  records: readonly ToolRecord[],
  now: Date
): Promise<string> {
  const [kept] = await transaction
    .select({ id: phaseVersions.id })
    .from(phaseVersions)
    .where(
      and(
        eq(phaseVersions.projectId, projectId),
        eq(phaseVersions.workbook, workbook),
        eq(phaseVersions.number, version)
      )
    )

  if (kept) {
    return kept.id
  }

  const [approved] = await transaction
    .select({ id: phaseSubmissions.id })
    .from(phaseSubmissions)
    .where(
      and(
        eq(phaseSubmissions.projectId, projectId),
        eq(phaseSubmissions.workbook, workbook),
        eq(phaseSubmissions.decision, "approved")
      )
    )
    .orderBy(desc(phaseSubmissions.decidedAt), desc(phaseSubmissions.id))
    .limit(1)

  // Asked before the app stopped offering a change to such a phase.
  if (!approved) {
    throw changeRefused(changeMessages.neverSubmitted)
  }

  const [added] = await transaction
    .insert(phaseVersions)
    .values({
      projectId,
      workbook,
      number: version,
      submissionId: approved.id,
      keptAt: now,
    })
    .returning({ id: phaseVersions.id })

  const versionId = added!.id

  if (records.length === 0) {
    return versionId
  }

  await transaction.insert(phaseVersionRecords).values(
    records.map((record) => ({
      versionId,
      toolId: record.toolId,
      recordId: record.id,
      payload: record.payload,
      // A locked record was submitted and approved, or the database refuses it.
      submittedBy: record.submittedBy!,
      submittedAt: record.submittedAt!,
      approvedBy: record.approvedBy!,
      approvedAt: record.approvedAt!,
    }))
  )

  return versionId
}

// The number a changed phase gets once it is approved again: one after the last
// kept, also when an older version was in force before the change.
export async function nextVersion(
  transaction: Transaction,
  { projectId, workbook }: PhaseOf
): Promise<number> {
  const [kept] = await transaction
    .select({ last: max(phaseVersions.number) })
    .from(phaseVersions)
    .where(
      and(
        eq(phaseVersions.projectId, projectId),
        eq(phaseVersions.workbook, workbook)
      )
    )

  return (kept?.last ?? 0) + 1
}
