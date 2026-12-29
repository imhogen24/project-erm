import type { WorkbookAiCheck } from "@/lib/ai-check"

import {
  constrReqsLoadsAiCheck,
  constrReqsLoadsKinds,
} from "./constr-reqs-loads-ai"
import {
  definitiveSpecAiCheck,
  definitiveSpecKinds,
} from "./definitive-spec-ai"
import { mathGroupsAiCheck, mathGroupsKinds } from "./math-groups-ai"

// AI-04 rules for 02C Embodiment & Math.
// Prelim Layout and CAD Clash & DFMA have plain count limits already checked by the app
// and get no AI helper rules.
export const aiCheck: WorkbookAiCheck = {
  kinds: {
    ...constrReqsLoadsKinds,
    ...mathGroupsKinds,
    ...definitiveSpecKinds,
  },
  screens: {
    [constrReqsLoadsAiCheck.toolId]: constrReqsLoadsAiCheck,
    [mathGroupsAiCheck.toolId]: mathGroupsAiCheck,
    [definitiveSpecAiCheck.toolId]: definitiveSpecAiCheck,
  },
}
