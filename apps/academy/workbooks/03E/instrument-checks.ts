import { controlVariablesOf } from "@/lib/control-limits"
import { allProblems, type GateCheck, type GateWork } from "@/lib/gate"
import { safetyTagTexts } from "@/lib/hazop"
import {
  channelRowsOf,
  channelTotals,
  instrumentsOf,
  machineIdsOf,
  namedTags,
  pidSheetsOf,
  savedOrphans,
  spareLimitOf,
} from "@/lib/instruments"
import { namedProblem } from "@/lib/named-problem"
import {
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"

import { LEAST_INSTRUMENTS, LEAST_SHEETS } from "./instrument-tables"

// The checks of the gate PG-5 about P5.2.

export const tooFew = (count: number, least: number, what: string) =>
  count < least ? { problem: `Only ${count} of ${least} ${what}.` } : {}

const share = (some: number, all: number) => `${some} of ${all}`

export const indexComplete: GateCheck = {
  id: "CHK-03",
  check: "Instrument index complete and in the PLC",
  screen: INSTRUMENT_PID,
  alsoScreens: [CONTROL_LIMITS],
  limits: [],
  needed: () =>
    `At least ${LEAST_INSTRUMENTS} instruments, each complete and in the PLC, and every variable measured`,
  run: ({ records }) => {
    const controls = records[CONTROL_LIMITS]
    const rows = instrumentsOf(records[INSTRUMENT_PID], controls)
    const measured = new Set(rows.flatMap(({ measures }) => measures))
    const variables = controlVariablesOf(controls).map(({ id }) => id)
    const unmeasured = variables.filter((id) => !measured.has(id))

    return {
      found: `${share(rows.filter(({ isSynced }) => isSynced).length, rows.length)}, ${share(variables.length - unmeasured.length, variables.length)} variables measured`,
      ...allProblems(
        tooFew(rows.length, LEAST_INSTRUMENTS, "instruments"),
        namedProblem(
          "Not complete",
          rows.flatMap(({ id, isComplete }) => (isComplete ? [] : [id]))
        ),
        // One that is not complete is named as that alone.
        namedProblem(
          "Not in the PLC",
          rows.flatMap(({ tag, isComplete, isSynced }) =>
            tag !== undefined && isComplete && !isSynced ? [tag] : []
          )
        ),
        namedProblem("No instrument measures", unmeasured)
      ),
    }
  },
}

export const sheetsDrawn: GateCheck = {
  id: "CHK-04",
  check: "P&ID sheets drawn, with every machine",
  screen: INSTRUMENT_PID,
  limits: [],
  needed: () =>
    `At least ${LEAST_SHEETS} sheet, each complete with its drawing, and every machine on one`,
  run: ({ records }) => {
    const payload = records[INSTRUMENT_PID]
    const sheets = pidSheetsOf(payload)
    const machines = machineIdsOf(payload)
    const missing = savedOrphans(payload, undefined).machines

    return {
      found: `${sheets.length} ${sheets.length === 1 ? "sheet" : "sheets"}, ${share(machines.length - missing.length, machines.length)} machines`,
      ...allProblems(
        sheets.length < LEAST_SHEETS
          ? { problem: `Add at least ${LEAST_SHEETS} P&ID sheet.` }
          : {},
        namedProblem(
          "Not complete",
          sheets.flatMap(({ id, isComplete }) => (isComplete ? [] : [id]))
        ),
        namedProblem("On no P&ID", missing)
      ),
    }
  },
}

// The tags that do not match, one sentence for each way: on no P&ID, not in the index, or
// named and not in the index. CHK-05 and the AI helper of P5.2 say the same.
export function tagProblemsOf(records: GateWork["records"]) {
  const orphans = savedOrphans(
    records[INSTRUMENT_PID],
    records[CONTROL_LIMITS],
    safetyTagTexts(records)
  )

  const ways: { key: string; says: string; tags: string[] }[] = [
    { key: "on-no-sheet", says: "On no P&ID", tags: orphans.onNoSheet },
    {
      key: "not-in-index",
      says: "On a P&ID, not in the index",
      tags: orphans.notInIndex,
    },
    {
      key: "named",
      says: "Named, but not in the index",
      tags: namedTags(orphans),
    },
  ]

  return {
    orphans,
    problems: ways.flatMap(({ key, says, tags }) => {
      const { problem } = namedProblem(says, tags)

      return problem === undefined ? [] : [{ key, problem, tags }]
    }),
  }
}

export const tagsMatch: GateCheck = {
  id: "CHK-05",
  check: "Every tag matches",
  screen: INSTRUMENT_PID,
  alsoScreens: [CONTROL_LIMITS, HAZOP_MATRIX, SAFETY_CLOSURE],
  limits: [],
  needed: () => "Every tag in the index and on a P&ID",
  run: ({ records }) => {
    const payload = records[INSTRUMENT_PID]
    const controls = records[CONTROL_LIMITS]
    const { orphans, problems } = tagProblemsOf(records)

    const hasInstrument = instrumentsOf(payload, controls).some(
      ({ tag }) => tag !== undefined
    )

    // One that is on a sheet and named too is one tag.
    const { size } = new Set([
      ...orphans.onNoSheet,
      ...orphans.notInIndex,
      ...orphans.named.map(({ tag }) => tag),
    ])

    return {
      found: size === 1 ? "1 does not match" : `${size} do not match`,
      ...allProblems(
        hasInstrument ? {} : { problem: "Add at least 1 instrument." },
        ...problems
      ),
    }
  },
}

export const enoughChannels: GateCheck = {
  id: "CHK-06",
  check: "Enough spare PLC channels, on backup power",
  screen: INSTRUMENT_PID,
  limits: ["spare_plc_channels"],
  needed: (limits) =>
    `At least ${spareLimitOf(limits)}% spare for each type in use, with UPS backup`,
  run: ({ records, limits }) => {
    const rows = channelRowsOf(records[INSTRUMENT_PID], limits)
    const used = rows.filter(({ active }) => active > 0)
    const { active, spare } = channelTotals(rows)

    return {
      found: `${active} active, ${spare} spare`,
      ...allProblems(
        used.length === 0 ? { problem: "No channel is active." } : {},
        namedProblem(
          "Not enough channels",
          used.flatMap(({ type, isEnough }) => (isEnough ? [] : [type]))
        ),
        namedProblem(
          "No backup power",
          used.flatMap(({ type, hasUps }) => (hasUps ? [] : [type]))
        )
      ),
    }
  },
}

export const instrumentChecks: readonly GateCheck[] = [
  indexComplete,
  sheetsDrawn,
  tagsMatch,
  enoughChannels,
]
