import type { ScreenRules } from "./rules"
import { workbook02BRules } from "./rules-02b"

// One registry of all workbook screen AI rules, keyed by toolId. Adding another screen
// or workbook only adds its rules to `allRules`.
const allRules: readonly ScreenRules[] = [...workbook02BRules]

const byTool = new Map<string, ScreenRules>(
  allRules.map((rules) => [rules.toolId, rules])
)

export const screenRulesOf = (toolId: string): ScreenRules | undefined =>
  byTool.get(toolId)

export const hasScreenRules = (toolId: string): boolean => byTool.has(toolId)
