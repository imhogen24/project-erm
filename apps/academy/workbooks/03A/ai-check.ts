import type { WorkbookAiCheck } from "@/lib/ai-check"

import { processSequenceAiCheck, processSequenceKinds } from "./process-sequence-ai"

// Each screen has a file of its own, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...processSequenceKinds },
  screens: { [processSequenceAiCheck.toolId]: processSequenceAiCheck },
}
