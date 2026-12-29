import type { Workbook } from "@/db/workbook-list"
import type { ScreenAiRules } from "@/lib/screen-ai/types"

import { rules02D } from "./02D/ai-rules"

// Each workbook that has screen AI rules registers its list here, one line per workbook,
// as workbooks/gates.ts registers gates. Nothing in the shared helper knows a workbook.
const byWorkbook: Partial<Record<Workbook, readonly ScreenAiRules[]>> = {
  "02D": rules02D,
}

const byToolId = new Map<string, ScreenAiRules>(
  Object.values(byWorkbook)
    .flat()
    .filter((rules): rules is ScreenAiRules => rules !== undefined)
    .map((rules) => [rules.toolId, rules])
)

export const screenAiRulesFor = (toolId: string): ScreenAiRules | undefined =>
  byToolId.get(toolId)
