import type { JsonObject } from "@/db/schema"

import { toolingChecklistValues } from "./tooling-checklist"

// Where a new D8.3 starts: `writer`, the Workshop Supervisor who started the
// shift's log, as its Lead Supervisor / HSE Officer. 2.0 opens on one empty
// row (`startsWithRow`).
export function safetyBriefingStart(writer?: string): JsonObject {
  return writer ? { supervisor: writer } : {}
}

// What D8.3's 3.0 shows that the system fills: the day the Workshop
// Supervisor signed, as on D8.2.
export function safetyBriefingValues(payload: JsonObject): JsonObject {
  return toolingChecklistValues(payload)
}
