import type { CheckResult } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import type { GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import type { LimitsNow } from "@/lib/project-limits"

export type NamedScreen = { toolId: string; name: string }

const namedIn = (
  screens: readonly NamedScreen[],
  toolId: string
): NamedScreen => ({
  toolId,
  name: screens.find((screen) => screen.toolId === toolId)?.name ?? toolId,
})

// The checks of a phase as its records and the project's limits are. Pure:
// reads no database, so both a real phase and the public demo run the same
// checks.
export function checksOf(
  workbook: Workbook,
  records: GateWork["records"],
  limits: LimitsNow,
  screens: readonly NamedScreen[]
): CheckResult[] {
  const work: GateWork = { records, limits }
  const named = (toolId: string) => namedIn(screens, toolId)

  return gateOf(workbook).checks.map((each) => ({
    id: each.id,
    check: each.check,
    needed: each.needed(limits),
    screen: named(each.screen),
    ...(each.alsoScreens && { alsoScreens: each.alsoScreens.map(named) }),
    ...each.run(work),
  }))
}
