import type { WorkbookAiCheck } from "@/lib/ai-check"

import { taktAndTocAiCheck, taktAndTocKinds } from "./takt-and-toc-ai"
import { timeStudyAiCheck, timeStudyKinds } from "./time-study-ai"

// Each screen has a file of its own, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...timeStudyKinds, ...taktAndTocKinds },
  screens: {
    [timeStudyAiCheck.toolId]: timeStudyAiCheck,
    [taktAndTocAiCheck.toolId]: taktAndTocAiCheck,
  },
}
