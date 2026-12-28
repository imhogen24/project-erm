import type { Transaction } from "@imhogen/engine/audit"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray } from "drizzle-orm"

import { phaseChangeRequests, type PhaseChangeRequest } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { heldBy } from "@/lib/phase-changes"
import type { Project } from "@/server/projects/with-project"
import {
  CLOSING_FEE_CHECK_ON,
  closingFeeOf,
} from "@/server/workspaces/closing-fee"

import { approvalsInForce } from "./approvals"
import { heldByOthers } from "./phase-errors"
import { openMarksOf } from "./read-marks"
import { phasesOf } from "./read-phases"

// Every open change request of these projects: those that wait, and those approved
// whose phase is not approved again yet. A phase has one at most.
export async function openChangesOf(
  database: Reader,
  projectIds: string[]
): Promise<PhaseChangeRequest[]> {
  return projectIds.length === 0
    ? []
    : database
        .select()
        .from(phaseChangeRequests)
        .where(
          and(
            inArray(phaseChangeRequests.projectId, projectIds),
            inArray(phaseChangeRequests.status, ["requested", "approved"])
          )
        )
}

// The approved change a phase is being worked on for, if there is one.
export async function changeInWork(
  database: Reader,
  { projectId, workbook }: { projectId: string; workbook: Workbook }
): Promise<PhaseChangeRequest | undefined> {
  const [change] = await database
    .select()
    .from(phaseChangeRequests)
    .where(
      and(
        eq(phaseChangeRequests.projectId, projectId),
        eq(phaseChangeRequests.workbook, workbook),
        eq(phaseChangeRequests.status, "approved")
      )
    )

  return change
}

// What the rules of lib/phase-changes.ts read, of one project. Inside a change it
// stays true until the transaction ends: whoever changes a phase or a request
// holds the project first.
export async function changeFacts(
  database: Reader,
  { id, serviceTrack }: Pick<Project, "id" | "serviceTrack">,
  {
    checkClosingFee = CLOSING_FEE_CHECK_ON,
    now,
  }: { checkClosingFee?: boolean; now?: Date } = {}
) {
  return {
    track: serviceTrack,
    phases: await phasesOf(database, id),
    openChanges: await openChangesOf(database, [id]),
    openMarks: await openMarksOf(database, id),
    approvals: await approvalsInForce(database, [id]),
    closingFeeOwed:
      (await closingFeeOf(database, id, { checkOn: checkClosingFee, now })) ===
      "owed",
  }
}

// Refuses to submit or approve a phase while another one holds it back. The caller
// has the project locked.
export async function assertNotHeld(
  transaction: Transaction,
  project: Pick<Project, "id" | "serviceTrack">,
  workbook: Workbook,
  step: "submit" | "approve",
  options?: { checkClosingFee?: boolean; now?: Date }
): Promise<void> {
  const held = heldBy(
    await changeFacts(transaction, project, options),
    workbook,
    step
  )

  if (held.length > 0) {
    throw heldByOthers(held)
  }
}
