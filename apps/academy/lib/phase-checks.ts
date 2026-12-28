import type { CheckResult } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { THESIS_PAGE, type GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import type { LimitsNow } from "@/lib/project-limits"

export type NamedScreen = { toolId: string; name: string }

// A screen of the phase, or the page Thesis, with its name.
export const namedIn = (
  screens: readonly NamedScreen[],
  toolId: string
): NamedScreen => ({
  toolId,
  name:
    toolId === THESIS_PAGE
      ? "Thesis"
      : (screens.find((screen) => screen.toolId === toolId)?.name ?? toolId),
})

// The checks of a phase as its records, the project's limits, the reviews of the thesis
// in the last phase and the approval of a test plan are. Pure: reads no database, so both a real phase and the public demo run the same
// checks.
export function checksOf(
  workbook: Workbook,
  records: GateWork["records"],
  limits: LimitsNow,
  screens: readonly NamedScreen[],
  {
    thesis,
    approvedWork,
    testPlan,
    given,
  }: Pick<GateWork, "thesis" | "approvedWork" | "testPlan" | "given"> = {}
): CheckResult[] {
  const work: GateWork = {
    records,
    limits,
    thesis,
    approvedWork,
    testPlan,
    given,
  }

  const named = (toolId: string) => namedIn(screens, toolId)

  return gateOf(workbook).checks.map((each) => ({
    id: each.id,
    check: each.check,
    needed: each.needed(limits, work),
    screen: named(each.screen),
    ...(each.alsoScreens && { alsoScreens: each.alsoScreens.map(named) }),
    ...each.run(work),
  }))
}
