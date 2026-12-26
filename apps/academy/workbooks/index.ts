import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { hasSamples } from "@/server/workbook-tools"

import { partsAndCost, problemAndObjective } from "./02A/samples"
import { conceptNote } from "./02B/samples"

// Every screen of every workbook, in the order the menu lists them. A new one is
// added here, and its ID in server/workbook-tools.ts.
const built: ToolDefinition[] = []

const samples = [problemAndObjective, partsAndCost, conceptNote]

export const allTools: readonly ToolDefinition[] = hasSamples
  ? [...built, ...samples]
  : built
