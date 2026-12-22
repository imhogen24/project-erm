import { eq } from "drizzle-orm"
import { z } from "zod"

import { people, type JsonObject } from "@/db/schema"
import { DELIVERY_LOCATION, standardTerms } from "@/lib/request-for-quotation"
import type { Transaction } from "@imhogen/engine/audit"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const signature = z
  .object({
    poSignature: z.object({ signedBy: z.string(), signedAt: z.string() }),
  })
  .transform((value) => value.poSignature)
  .optional()
  .catch(undefined)

// What a new RFQ starts on: the sheet's delivery location and its four
// standard terms, each of which the PO may change before signing.
export function requestForQuotationStart(): JsonObject {
  return {
    deliveryLocation: DELIVERY_LOCATION,
    terms: standardTerms.map((term) => ({ term })),
  }
}

// What D7.3 shows that the system fills: the PO who signed it, or the one
// writing it until then, and the day it was signed, as both the Date
// Issued and 5.0's Date.
export async function requestForQuotationValues(
  database: Reader,
  record: ShownRecord,
  writer: string | undefined
): Promise<JsonObject> {
  const signed = signature.parse(record?.payload ?? {})

  if (!signed) {
    return { issuedBy: writer ?? null }
  }

  const [signer] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, signed.signedBy))

  const day = signed.signedAt.slice(0, 10)

  return {
    issuedBy: signer?.name ?? writer ?? null,
    dateIssued: day,
    signedDate: day,
  }
}
