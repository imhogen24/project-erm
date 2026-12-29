import type { WorkbookAiCheck } from "@/lib/ai-check"

import { organsAiCheck, organsKinds } from "./organs-ai"

// AI screen-check rules for 02B Concept Synthesis.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...organsKinds },
  screens: { [organsAiCheck.toolId]: organsAiCheck },
}
