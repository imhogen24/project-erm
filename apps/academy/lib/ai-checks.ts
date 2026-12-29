import {
  sharedKinds,
  type CheckKind,
  type ScreenAiCheck,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { allAiChecks } from "@/workbooks/ai-checks"

export { allAiChecks }

export type ResolvedScreenAiCheck = {
  rule: ScreenAiCheck
  kinds: Readonly<Record<string, CheckKind>>
}

// Finds the AI check rule and merged kinds for one screen from the registered workbooks
// (or a custom list of workbook rules, such as in tests).
export function screenAiCheckOf(
  toolId: string,
  checks: readonly WorkbookAiCheck[] = Object.values(allAiChecks).filter(
    (each): each is WorkbookAiCheck => each !== undefined
  )
): ResolvedScreenAiCheck | undefined {
  for (const workbook of checks) {
    const rule = workbook.screens[toolId]

    if (rule) {
      return {
        rule,
        kinds: { ...sharedKinds, ...workbook.kinds },
      }
    }
  }

  return undefined
}

// The same, for a screen that shows its suggestions to people.
export function shownAiCheckOf(
  toolId: string
): ResolvedScreenAiCheck | undefined {
  const resolved = screenAiCheckOf(toolId)

  return resolved?.rule.whatIsSent === undefined ? undefined : resolved
}
