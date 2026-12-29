import type { WorkbookAiCheck } from "@/lib/ai-check"

import { feaResultsAiCheck, feaResultsKinds } from "./fea-results-ai"
import { meshParityAiCheck, meshParityKinds } from "./mesh-parity-ai"
import { vvCharterAiCheck, vvCharterKinds } from "./vv-charter-ai"

// AI-04, the fault-warning critic. Each screen has a file of its own beside
// mesh-parity-ai.ts, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: {
    ...vvCharterKinds,
    ...meshParityKinds,
    ...feaResultsKinds,
  },
  screens: {
    [vvCharterAiCheck.toolId]: vvCharterAiCheck,
    [meshParityAiCheck.toolId]: meshParityAiCheck,
    [feaResultsAiCheck.toolId]: feaResultsAiCheck,
  },
}
