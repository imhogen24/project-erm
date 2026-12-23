// The ERM's record hooks: what records do for particular ERM tools, which the
// engine calls at fixed points (@imhogen/engine/records/hooks). Loaded once as
// the ERM starts (instrumentation.ts), and by its test setup and scripts.
import { defineRecordHooks } from "@imhogen/engine/records/hooks"

import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { coatingHeld } from "@/server/fabrication/batch-qc"

defineRecordHooks({
  // D8.4's coat waits for a D8.5 that clears the batch.
  signOffHeld: (toolId, payload, row) =>
    toolId === ROUTING_TRAVELER ? coatingHeld(payload, row) : undefined,
})
