import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { startingChecks } from "@/lib/tooling-checklist"

const signature = z
  .object({
    wsSignature: z.object({ signedAt: z.string() }).optional().catch(undefined),
  })
  .catch({})

// Where a new D8.2 starts: the sheet's five checks, each still to be
// answered, and `writer`, the Workshop Supervisor who started the shift, as
// its Executing Supervisor.
export function toolingChecklistStart(writer?: string): JsonObject {
  return {
    ...(writer && { supervisor: writer }),
    checks: startingChecks.map((each) => ({ ...each })),
  }
}

// What D8.2's 3.0 shows that the system fills: the day the Workshop
// Supervisor signed.
export function toolingChecklistValues(payload: JsonObject): JsonObject {
  const signedOn = signature.parse(payload).wsSignature?.signedAt?.slice(0, 10)

  return signedOn ? { signedDate: signedOn } : {}
}
