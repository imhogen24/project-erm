import type { Workbook } from "@/db/workbook-list"
import type { ResultsOf } from "@/lib/results"
import { inUseByWorkbook } from "@/server/workbook-tools"

import { results as results03B } from "./03B/results"
import { results as results03D } from "./03D/results"
import { results as results04H } from "./04H/results"

type ResultsByWorkbook = Partial<Record<Workbook, ResultsOf>>

// What each finished workbook gives that can start a linked project, one file per
// workbook. A workbook that gives nothing is not here.
const built: ResultsByWorkbook = {
  "03B": results03B,
  "03D": results03D,
  "04H": results04H,
}

// Of a workbook that still misses screens, for development and tests only. The stage
// that finishes it moves them to `built`.
const unfinished: ResultsByWorkbook = {}

export const allResults: ResultsByWorkbook = inUseByWorkbook(built, unfinished)
