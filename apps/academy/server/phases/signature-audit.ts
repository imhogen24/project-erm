import type { JsonObject } from "@imhogen/engine/db/schema"

import type { PhaseSignature } from "@/db/schema"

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
