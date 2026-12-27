import type { JsonObject } from "@imhogen/engine/db/schema"

import type { PhaseSignature } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

// How an answer to a row of the release list reads in the audit log.
export const releaseField = (workbook: Workbook, item: string) =>
  `release.${workbook}.${item}`

// How the team's texts about a failed test read in the audit log.
export const explanationField = (workbook: Workbook, testId: string) =>
  `test.${workbook}.${testId}`

// How a signature reads in the audit log.
export const signatureField = ({
  workbook,
  role,
}: Pick<PhaseSignature, "workbook" | "role">) => `signature.${workbook}.${role}`

export const signatureValue = ({
  personId,
  signedAt,
  comment,
}: Pick<PhaseSignature, "personId" | "signedAt" | "comment">): JsonObject => ({
  personId,
  signedAt: signedAt.toISOString(),
  comment,
})
