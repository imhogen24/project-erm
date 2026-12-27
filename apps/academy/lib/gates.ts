import type { Gate } from "@/lib/gate"
import type { Workbook } from "@/db/workbook-list"
import { allGates } from "@/workbooks/gates"

// A test may put a gate of its own here.
export { allGates }

const empty: Gate = { checks: [], releases: [], signsFor: {} }

// The checks, the release list and what each role signs for at the end of a
// workbook's phase. Empty until the stage that builds the workbook adds them.
export const gateOf = (workbook: Workbook): Gate => allGates[workbook] ?? empty
