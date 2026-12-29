import type { WorkbookAiCheck } from "@/lib/ai-check"

import { designBasisAiCheck, designBasisKinds } from "./design-basis-ai"
import { energyBalanceAiCheck, energyBalanceKinds } from "./energy-balance-ai"
import { massBalanceAiCheck, massBalanceKinds } from "./mass-balance-ai"

// Each screen has a file of its own, and adds its kinds and its check here.
export const aiCheck: WorkbookAiCheck = {
  kinds: { ...designBasisKinds, ...massBalanceKinds, ...energyBalanceKinds },
  screens: {
    [designBasisAiCheck.toolId]: designBasisAiCheck,
    [massBalanceAiCheck.toolId]: massBalanceAiCheck,
    [energyBalanceAiCheck.toolId]: energyBalanceAiCheck,
  },
}
