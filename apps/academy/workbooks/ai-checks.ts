import type { Workbook } from "@/db/workbook-list"
import type { WorkbookAiCheck } from "@/lib/ai-check"

import { aiCheck as aiCheck02A } from "./02A/ai-check"
import { aiCheck as aiCheck02D } from "./02D/ai-check"
import { aiCheck as aiCheck02B } from "./02B/ai-check"

export type AiChecksByWorkbook = Partial<Record<Workbook, WorkbookAiCheck>>

// One entry per workbook that has AI screen-check rules, following workbooks/gates.ts.
export const allAiChecks: AiChecksByWorkbook = {
  "02A": aiCheck02A,
  "02D": aiCheck02D,
  "02B": aiCheck02B,
}
