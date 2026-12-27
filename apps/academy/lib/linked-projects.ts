import { phaseCode } from "@/lib/phase-changes"
import { phaseResultRules } from "@/lib/phase-results"
import type { OnRoute } from "@/lib/phase-road"
import { routes } from "@/lib/project-routes"

// Why a project may not feed a linked one, or nothing. An approval in force counts
// also while its phase is open for a change.
export function linkedRefusal({
  track,
  approvals,
}: OnRoute): string | undefined {
  for (const phase of routes[track].phases) {
    const approval = approvals.find(
      ({ workbook }) => workbook === phase.workbook
    )

    const ended = approval?.isThesisOnly
      ? "ended with a thesis-only pass"
      : approval?.result && phaseResultRules[approval.result].blocksLinked

    if (ended) {
      return `${phaseCode(phase)} ${ended}, so this project cannot feed a linked project.`
    }
  }

  return undefined
}
