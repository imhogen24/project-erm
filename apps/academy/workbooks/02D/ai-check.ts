import type { WorkbookAiCheck } from "@/lib/ai-check"

import { meshParityAiCheck, meshParityKinds } from "./mesh-parity-ai"

// AI-04, the fault-warning critic. Each screen has a file of its own beside
// mesh-parity-ai.ts, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...meshParityKinds },
  screens: { [meshParityAiCheck.toolId]: meshParityAiCheck },
}
