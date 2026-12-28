import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { tableOf, type GateWork } from "@/lib/gate"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { SEARCH_STRATEGY, SOURCE_SCREENING } from "@/lib/tool-id"

import { leastOf, rowStates, totalsOf } from "../settled-tables"
import { funnelRows, LOW, PASS } from "./funnel-table"
import { countIn, NOT_A_COUNT, wrongCount } from "./record-count"
import { reviews, searches } from "./search-tables"
import {
  DROPPED_AT_SCREEN,
  DROPPED_IN_FULL,
  INCLUDED,
  PENDING,
  sources,
  sourceStates,
} from "./source-table"

// How the records of a literature search add up, from the first search to the last
// source. The page as it is typed, the server and the checks all count with the
// functions here.

export const DROPPED = "droppedUnlisted"

const NONE = "-"

const shown = (count: number | undefined) => count?.toString() ?? NONE

// Records Found minus Duplicates, undefined while one of them is missing or wrong.
export function netUnique(row: JsonObject): number | undefined {
  const found = countIn(row.found)
  const duplicates = countIn(row.duplicates)

  return found === undefined || duplicates === undefined || duplicates > found
    ? undefined
    : found - duplicates
}

// The records of the finished searches that were run. A planned one found nothing yet.
export function searchTotals(payload: JsonObject | undefined) {
  const states = rowStates(searches, payload)

  const run = tableOf(payload, searches.field.key).filter(
    (_, index) => states[index]!.isSettled
  )

  const sumOf = (key: string) =>
    run.reduce((sum, row) => sum + (countIn(row[key]) ?? 0), 0)

  const found = sumOf("found")
  const duplicates = sumOf("duplicates")

  return { found, duplicates, unique: found - duplicates }
}

// The records at each stage. `unaccounted` is what is neither dropped nor listed, below 0
// when more are dropped or listed than were found. What needs the typed number of dropped
// records is undefined while that is missing or wrong.
export function screeningCounts(records: GateWork["records"]) {
  const totals = searchTotals(records[SEARCH_STRATEGY])
  const payload = records[SOURCE_SCREENING]
  const dropped = countIn(payload?.[DROPPED])
  const finished = sourceStates(payload).filter(({ isFinished }) => isFinished)

  const at = (...stages: string[]) =>
    finished.filter(({ stage = "" }) => stages.includes(stage)).length

  const droppedAtScreen = at(DROPPED_AT_SCREEN)

  return {
    ...totals,
    dropped,
    screenedOut: dropped === undefined ? undefined : dropped + droppedAtScreen,
    readInFull: finished.length - droppedAtScreen,
    droppedInFull: at(DROPPED_IN_FULL),
    included: at(INCLUDED),
    excluded: at(DROPPED_AT_SCREEN, DROPPED_IN_FULL),
    pending: at(PENDING),
    unaccounted:
      dropped === undefined
        ? undefined
        : totals.unique - dropped - finished.length,
  }
}

export const leastUnique = (limits: LimitsNow): number =>
  limits.min_unique_records ?? startingLimits.min_unique_records ?? 0

function shareOf(count: number, unique: number): string {
  if (unique === 0) {
    return NONE
  }

  return count === unique ? "100%" : `${((count / unique) * 100).toFixed(1)}%`
}

// The four stages, from the first search to the last source.
export function funnelOf({ records, limits }: GateWork): JsonObject[] {
  const counts = screeningCounts(records)
  const uniqueTarget = leastUnique(limits)
  const sourceTarget = leastOf(sources, limits)

  const stages = [
    {
      count: counts.found,
      share: NONE,
      drop: counts.duplicates,
      target: uniqueTarget,
    },
    {
      count: counts.unique,
      share: shareOf(counts.unique, counts.unique),
      drop: counts.screenedOut,
      target: uniqueTarget,
    },
    {
      count: counts.readInFull,
      share: shareOf(counts.readInFull, counts.unique),
      drop: counts.droppedInFull,
      target: sourceTarget,
    },
    {
      count: counts.included,
      share: shareOf(counts.included, counts.unique),
      drop: 0,
      target: sourceTarget,
    },
  ]

  return stages.map(({ count, share, drop, target }, index) => ({
    ...funnelRows[index]!,
    count: shown(count),
    share,
    drop: shown(drop),
    target: shown(target),
    compliance: count >= target ? PASS : LOW,
  }))
}

const searchCounts = totalsOf(reviews, searches)

// What the app fills in on P3.1 as it is typed.
export function searchValues(payload: JsonObject): JsonObject {
  const { found, duplicates, unique } = searchTotals(payload)

  return {
    searches: tableOf(payload, searches.field.key).map((row) => ({
      ...row,
      net: shown(netUnique(row)),
    })),
    ...searchCounts(payload),
    totalRecords: shown(found),
    duplicateRecords: shown(duplicates),
    uniqueRecords: shown(unique),
  }
}

// What the app fills in on P3.2 as it is typed. `records` holds P3.1 as it is saved.
export function screeningValues(
  payload: JsonObject,
  { records, limits }: GateWork
): JsonObject {
  const now = { ...records, [SOURCE_SCREENING]: payload }
  const states = sourceStates(payload)

  const decided = states.filter(
    ({ stage }) => stage !== undefined && stage !== PENDING
  ).length

  return {
    sources: tableOf(payload, sources.field.key).map((row, index) => ({
      ...row,
      include: states[index]!.include,
    })),
    [sources.count.key]: `${decided} of ${states.length}`,
    funnel: funnelOf({ records: now, limits }),
    unaccounted: shown(screeningCounts(now).unaccounted),
  }
}

export const screeningProblems = (payload: JsonObject): FieldError[] =>
  wrongCount(payload[DROPPED]) ? [{ field: DROPPED, message: NOT_A_COUNT }] : []
