import { listTools } from "@imhogen/engine/tools/registry"
import { usedFields } from "@imhogen/engine/tools/used-fields"

import type { Workbook } from "@/db/workbook-list"
import type { Gate, GateUse } from "@/lib/gate"
import { gateOf } from "@/lib/gates"

// Every field of another screen that a phase uses, with its own screen that does: what
// the definitions of its screens name, and what its checks and calculations read
// (`uses` in the workbook's gate.ts).
export const usesOf = (
  workbook: Workbook,
  gate: Pick<Gate, "uses"> = gateOf(workbook)
): GateUse[] => [
  ...listTools({ workbook }).flatMap((screen) =>
    usedFields(screen).map((used) => ({ screen: screen.id, ...used }))
  ),
  ...(gate.uses ?? []),
]
