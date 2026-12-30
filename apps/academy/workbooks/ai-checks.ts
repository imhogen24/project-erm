import type { Workbook } from "@/db/workbook-list"
import type { WorkbookAiCheck } from "@/lib/ai-check"

import { aiCheck as aiCheck02A } from "./02A/ai-check"
import { aiCheck as aiCheck02B } from "./02B/ai-check"
import { aiCheck as aiCheck02C } from "./02C/ai-check"
import { aiCheck as aiCheck02D } from "./02D/ai-check"
import { aiCheck as aiCheck02E } from "./02E/ai-check"
import { aiCheck as aiCheck02F } from "./02F/ai-check"
import { aiCheck as aiCheck03A } from "./03A/ai-check"
import { aiCheck as aiCheck03B } from "./03B/ai-check"
import { aiCheck as aiCheck03C } from "./03C/ai-check"
import { aiCheck as aiCheck03F } from "./03F/ai-check"
import { aiCheck as aiCheck03D } from "./03D/ai-check"
import { aiCheck as aiCheck03E } from "./03E/ai-check"
import { aiCheck as aiCheck03G } from "./03G/ai-check"
import { aiCheck as aiCheck04D } from "./04D/ai-check"
import { aiCheck as aiCheck04E } from "./04E/ai-check"
import { aiCheck as aiCheck04B } from "./04B/ai-check"
import { aiCheck as aiCheck04F } from "./04F/ai-check"
import { aiCheck as aiCheck04G } from "./04G/ai-check"
import { aiCheck as aiCheck04A } from "./04A/ai-check"
import { aiCheck as aiCheck04C } from "./04C/ai-check"

export type AiChecksByWorkbook = Partial<Record<Workbook, WorkbookAiCheck>>

// One entry per workbook that has AI screen-check rules, following workbooks/gates.ts.
export const allAiChecks: AiChecksByWorkbook = {
  "02A": aiCheck02A,
  "02B": aiCheck02B,
  "02C": aiCheck02C,
  "02D": aiCheck02D,
  "02E": aiCheck02E,
  "02F": aiCheck02F,
  "03A": aiCheck03A,
  "03B": aiCheck03B,
  "03C": aiCheck03C,
  "03F": aiCheck03F,
  "03D": aiCheck03D,
  "03E": aiCheck03E,
  "03G": aiCheck03G,
  "04D": aiCheck04D,
  "04E": aiCheck04E,
  "04B": aiCheck04B,
  "04F": aiCheck04F,
  "04G": aiCheck04G,
  "04A": aiCheck04A,
  "04C": aiCheck04C,
}
