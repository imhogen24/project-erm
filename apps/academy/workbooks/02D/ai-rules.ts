import type { ScreenAiRules } from "@/lib/screen-ai/types"

import { meshParityAiRules } from "./mesh-parity-ai"

// AI helper rules for workbook 02D (Simulation & V&V). Additional screens of 02D
// (such as V&V Charter & BCs and FEA Results & Opt) add their own file beside
// mesh-parity-ai.ts and register one entry in this list.
export const rules02D: readonly ScreenAiRules[] = [meshParityAiRules]
