import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { hasUnfinished } from "@/server/workbook-tools"

import { cyclePlan } from "./02A/cycle-plan"
import { designBrief } from "./02A/design-brief"
import { lifePhaseAnalysis } from "./02A/life-phase-analysis"
import { planAndStrategy } from "./02A/plan-and-strategy"
import { partsAndCost } from "./02A/samples"
import { conceptNote } from "./02B/samples"
import { feasibilityResult } from "./04E/samples"
import { hypothesisResult } from "./04F/samples"

// Every screen of every finished workbook, in the order the menu lists them. A
// new one is added here, and its ID in server/workbook-tools.ts.
const built: ToolDefinition[] = []

// The screens of a workbook that still misses some, and the samples.
const unfinished: ToolDefinition[] = [
  designBrief,
  lifePhaseAnalysis,
  planAndStrategy,
  cyclePlan,
  partsAndCost,
  conceptNote,
  feasibilityResult,
  hypothesisResult,
]

export const allTools: readonly ToolDefinition[] = hasUnfinished
  ? [...built, ...unfinished]
  : built
