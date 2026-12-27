import type { Workbook } from "@/db/workbook-list"
import type { ResultsOf } from "@/lib/results"
import { hasUnfinished } from "@/server/workbook-tools"

import { results as results03B } from "./03B/results"
import { unfinishedResults as unfinishedResults03D } from "./03D/results"

type ResultsByWorkbook = Partial<Record<Workbook, ResultsOf>>

// What each finished workbook gives that can start a linked project, one file per
// workbook. A workbook that gives nothing is not here.
const built: ResultsByWorkbook = { "03B": results03B }

// Of a workbook that still misses screens, for development and tests only. The stage
// that finishes it moves them to `built`.
const unfinished: ResultsByWorkbook = { "03D": unfinishedResults03D }

export const allResults: ResultsByWorkbook = hasUnfinished
  ? { ...built, ...unfinished }
  : built
