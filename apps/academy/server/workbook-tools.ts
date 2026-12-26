import type { Workbook } from "@/db/workbook-list"
import { env } from "@/env"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"

type ToolIds = Partial<Record<Workbook, readonly string[]>>

// The IDs of each finished workbook's screens, in the order the menu lists them.
// Who may do what with them (app-definition.ts) is made from this. A workbook is
// listed here only once all its screens are built: a team could submit a phase
// that misses some.
const built: ToolIds = {}

// In development and tests only: the screens of a workbook that still misses
// some, and S2 to S5, small samples that show the tool page works. Finishing a
// workbook moves its screens to `built` and deletes its samples, here and in
// workbooks/<workbook>/samples.ts.
const unfinished: ToolIds = {
  "02A": [
    DESIGN_BRIEF,
    LIFE_PHASE_ANALYSIS,
    PLAN_AND_STRATEGY,
    CYCLE_PLAN,
    "S2",
  ],
  "02B": ["S3"],
  "04E": ["S4"],
  "04F": ["S5"],
}

export const hasUnfinished = env.NODE_ENV !== "production"

export const workbookTools: ToolIds = hasUnfinished
  ? { ...unfinished, ...built }
  : built
