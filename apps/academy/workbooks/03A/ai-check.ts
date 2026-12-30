import type { WorkbookAiCheck } from "@/lib/ai-check"

import { scopeKinds } from "../scope-ai"
import { processSequenceAiCheck, processSequenceKinds } from "./process-sequence-ai"
import {
  gembaAiCheck,
  scopeAiCheck,
  scopeAndGembaKinds,
} from "./scope-and-gemba-ai"

// Each screen has a file of its own, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...scopeKinds, ...scopeAndGembaKinds, ...processSequenceKinds },
  screens: {
    [scopeAiCheck.toolId]: scopeAiCheck,
    [gembaAiCheck.toolId]: gembaAiCheck,
    [processSequenceAiCheck.toolId]: processSequenceAiCheck,
  },
}
