import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { deliverables } from "@/lib/technical-data-package"
import type { Transaction } from "@imhogen/engine/audit"
import { clientAndValue } from "@/server/handoff/handoff"

type Reader = Pick<Transaction, "select">

const signedAt = z.object({ signedAt: z.string() }).optional().catch(undefined)

// Where D10.3 starts: `writer`, the AE opening it, as Compiled By, and the
// sheet's five deliverables.
export function packageStart(writer: string): JsonObject {
  return {
    compiledBy: writer,
    deliverables: deliverables.map(({ description }, index) => ({
      sn: `2.${index + 1}`,
      description,
    })),
  }
}

// What D10.3 shows that the system fills: the client's organisation, and
// the day the Head of Engineering signed.
export async function packageValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const known = await clientAndValue(database, projectId)

  const signedOn = signedAt.parse(payload.heSignature)?.signedAt.slice(0, 10)

  return {
    clientOrganization: known?.clientName ?? "",
    ...(signedOn && { signedDate: signedOn }),
  }
}
