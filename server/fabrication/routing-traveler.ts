import type { JsonObject } from "@/db/schema"
import { stages } from "@/lib/routing-traveler"

import { toolingChecklistValues } from "./tooling-checklist"

// Where a new D8.4 starts: `writer`, the Workshop Supervisor who started the
// batch, as Traveler Issued By, `today` as Date Issued, and the sheet's
// six stages with the work and tools each takes, which the WS may change.
export function routingTravelerStart(
  writer?: string,
  today = new Date()
): JsonObject {
  return {
    ...(writer && { issuedBy: writer }),
    dateIssued: today.toISOString().slice(0, 10),
    stages: stages.map(({ stage, process, tools }) => ({
      stage,
      process,
      tools,
    })),
  }
}

// What D8.4 shows that the system fills: the day the Workshop Supervisor
// signed, as on D8.2.
export function routingTravelerValues(payload: JsonObject): JsonObject {
  return toolingChecklistValues(payload)
}
