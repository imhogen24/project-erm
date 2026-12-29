import type { Workbook } from "@/db/workbook-list"
import type { WorkbookAiCheck } from "@/lib/ai-check"

import { aiCheck as aiCheck02A } from "./02A/ai-check"
import { aiCheck as aiCheck02B } from "./02B/ai-check"
import { aiCheck as aiCheck02D } from "./02D/ai-check"
import { aiCheck as aiCheck02E } from "./02E/ai-check"
import { aiCheck as aiCheck02F } from "./02F/ai-check"
import { aiCheck as aiCheck04D } from "./04D/ai-check"
import { aiCheck as aiCheck04E } from "./04E/ai-check"

export type AiChecksByWorkbook = Partial<Record<Workbook, WorkbookAiCheck>>

// One entry per workbook that has AI screen-check rules, following workbooks/gates.ts.
export const allAiChecks: AiChecksByWorkbook = {
  "02A": aiCheck02A,
  "02B": aiCheck02B,
  "02D": aiCheck02D,
  "02E": aiCheck02E,
  "02F": aiCheck02F,
  "04D": aiCheck04D,
  "04E": aiCheck04E,
}
