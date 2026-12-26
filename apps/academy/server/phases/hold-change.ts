import type { Transaction } from "@imhogen/engine/audit"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import { phaseChangeRequests, type PhaseChangeRequest } from "@/db/schema"
import { changeMessages } from "@/lib/phase-changes"
import { projectNotFound } from "@/server/projects/project-errors"

import { changeRefused } from "./phase-errors"

// The change request that waits, held until the transaction ends. The caller has
// the project locked. Refused once somebody decided or withdrew it.
export async function holdWaitingChange(
  transaction: Transaction,
  { projectId, requestId }: { projectId: string; requestId: string }
): Promise<PhaseChangeRequest> {
  const [request] = isUuid(requestId)
    ? await transaction
        .select()
        .from(phaseChangeRequests)
        .where(
          and(
            eq(phaseChangeRequests.id, requestId),
            eq(phaseChangeRequests.projectId, projectId)
          )
        )
        .for("update")
    : []

  if (!request) {
    throw projectNotFound()
  }

  if (request.status !== "requested") {
    throw changeRefused(
      request.status === "withdrawn"
        ? changeMessages.withdrawn
        : changeMessages.decidedAlready
    )
  }

  return request
}
