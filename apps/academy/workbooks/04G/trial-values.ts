import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  gridCellKey,
  gridNumber,
  itemGridOf,
  workedKeyOf,
} from "@imhogen/engine/fields/item-grid"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { testKinds, type TestKind } from "@/db/project-lists"
import { RETEST_FIRST } from "@/lib/change-orders"
import { NOT_RUN } from "@/lib/failed-tests"
import { finishedRows } from "@/lib/finished-rows"
import { tableOf, type GateTest, type GateWork } from "@/lib/gate"
import { numbersByRow } from "@/lib/grid-numbers"
import type { Around } from "@/lib/live-values"
import { shortNumber } from "@/lib/parameter-numbers"
import { NOT_SET, rounded } from "@/lib/project-limits"
import { asChecked, textIn } from "@/lib/proto-kit"
import { AT_LEAST, AT_MOST, BETWEEN } from "@/lib/spec-lists"
import {
  inUnit,
  meetsTarget,
  targetIn,
  targetText,
  type Target,
} from "@/lib/spec-targets"
import { isRowStarted } from "@/lib/started-rows"
import {
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"

import {
  instrumentPick,
  instrumentsIn,
  notCalibrated,
  uncalibratedOn,
} from "../instrument-picks"
import { YES } from "../settled-tables"
import { inspections, PASS } from "./pre-trial-tables"
import { criteria } from "./proof-tables"
import { architecture } from "./rig-tables"
import {
  inspectionStates,
  trialClearance,
  TRIALS_CLEARED,
  TRIALS_ON_HOLD,
} from "./trial-clearance"
import {
  CLOSED,
  CRITICAL,
  FAIL,
  inputsSet,
  issuesTable,
  PENDING,
  readingsGrid,
  rigInputs,
  RUN,
  TRIAL_LOCK,
  trialsTable,
  VALUE,
} from "./trial-tables"

// What the app works out on P7.4 and what is wrong in it: pure functions of the saved
// answers of P7.1 to P7.4. The screen shows them as people type, CHK-07 to CHK-10 read
// them, and failedPocTrials hands failed or unrun trials to the thesis-only gate.

export const NOT_CLEARED =
  "The rig is not cleared for trials. Finish P7.1 to P7.3 first."

export const TYPE_MEASURED = "Type what you measured."

export const TYPE_SET = "Type what you set."

export const PICK_DATE = "Pick the day of the trial."

export const SAY_MODIFICATION = "Say what you changed."

export const notCheckedMessage = (trialId: string, critId: string) =>
  `${trialId} is not checked against ${critId}. Pick it, or empty this.`

const NOTHING = "-"

const kindIn = z.enum(testKinds).optional().catch(undefined)

type Criterion = {
  id: string
  name: string
  kind: TestKind | undefined
  target: Target
  unit: string
}

const criteriaListOf = (proof: JsonObject | undefined): Criterion[] =>
  tableOf(proof, criteria.field.key).flatMap((row) => {
    const id = textIn(row, "id")

    return id === ""
      ? []
      : [
          {
            id,
            name: textIn(row, "criterion"),
            kind: kindIn.parse(row.kind),
            target: targetIn(row),
            unit: textIn(row, "unit"),
          },
        ]
  })

// The IDs of started criteria on P7.1, for CHK-07's coverage rule.
export const startedCriteriaIds = (proof: JsonObject | undefined): string[] =>
  tableOf(proof, criteria.field.key).flatMap((row) => {
    const id = textIn(row, "id")

    return id !== "" && isRowStarted(criteria.field, row) ? [id] : []
  })

const withCriteriaOptions = (proof: JsonObject | undefined): TableField => {
  const checked = asChecked(trialsTable)

  return {
    ...checked,
    columns: checked.columns.map((column) =>
      column.type === "select" && Array.isArray(column.optionsFrom)
        ? {
            ...column,
            options: ownRowOptions(
              column.optionsFrom.map((source) => ({
                ...source,
                tool: undefined,
              })),
              proof ?? {}
            ),
          }
        : column
    ),
  }
}

export type TrialResult =
  | typeof PASS
  | typeof FAIL
  | typeof NOT_RUN
  | typeof PENDING

// A criterion that a trial read outside its limit.
export type MissedCriterion = {
  id: string
  reading: number
  target: Target
  unit: string
  // Also of one with no kind yet.
  isSafety: boolean
}

export type PocTrial = {
  id: string
  scenario: string
  criteria: string[]
  ran: string
  result: TrialResult
  // Safety if any missed criterion (on Fail) or any checked criterion (on Not run) is
  // Safety, has no kind, or was removed. Otherwise Performance.
  kind: TestKind
  // Formatted text of each missed criterion (on Fail), or all checked criteria (on Not run).
  needed: string
  // Formatted readings of each missed criterion (only on Fail).
  found?: string
  // Of a trial that ran, also while another reading of it is missing.
  missed: MissedCriterion[]
  wrong: { column: string; message: string }[]
  // Whether every set input was typed.
  hasInputs: boolean
  missingReadings: string[]
  extraReadings: string[]
  isComplete: boolean
  isReported: boolean
}

const pickedInstrumentsOn = (preTrial: JsonObject | undefined): string[] => [
  ...new Set(
    tableOf(preTrial, inspections.field.key).flatMap((row) =>
      picksOf(textIn(row, instrumentPick.key))
    )
  ),
]

// The inputs of the rig, and what was set of them in a trial.
function setInputsIn(payload: JsonObject | undefined) {
  const ids = tableOf(payload, rigInputs.key).map((row) => textIn(row, "id"))
  const inputIds = [...new Set(ids)].filter((id) => id !== "")
  const { cells } = itemGridOf(payload?.[inputsSet.key])

  return { inputIds, inputsOf: numbersByRow(cells, inputIds, VALUE) }
}

export function pocTrialsOf(records: GateWork["records"]): PocTrial[] {
  const payload = records[TRIAL_LOG]
  const proof = records[PROOF_AND_BOUNDARY]
  const preTrial = records[PRE_TRIAL]

  const allCriteria = criteriaListOf(proof)
  const criteriaMap = new Map(allCriteria.map((each) => [each.id, each]))

  const { inputIds, inputsOf } = setInputsIn(payload)
  const readingsCells = itemGridOf(payload?.[readingsGrid.key]).cells
  const readingsOf = numbersByRow(readingsCells, criteriaMap.keys(), VALUE)

  const register = instrumentsIn(preTrial)
  const pickedInstruments = pickedInstrumentsOn(preTrial)

  // Every trial has the same instruments, so a day is judged once.
  const lateByDay = new Map<string, string[]>()

  const lateOn = (trialDate: string) => {
    const late =
      lateByDay.get(trialDate) ??
      uncalibratedOn(
        { [instrumentPick.key]: pickedInstruments.join(", "), trialDate },
        "trialDate",
        register
      )

    lateByDay.set(trialDate, late)

    return late
  }

  const finished = finishedRows(withCriteriaOptions(proof), payload)

  return tableOf(payload, trialsTable.key).map((row, index): PocTrial => {
    const id = textIn(row, "id")
    const scenario = textIn(row, "scenario")
    const checkedIds = picksOf(textIn(row, "criteria"))
    const isChecked = new Set(checkedIds)
    const ran = textIn(row, "ran")
    const isRun = ran === RUN

    const hasInputs = inputsOf(id).size === inputIds.length

    const missingReadings = isRun
      ? checkedIds.filter(
          (critId) =>
            criteriaMap.has(critId) &&
            gridNumber(readingsCells[critId]?.[id]?.[VALUE]) === undefined
        )
      : []

    const extraReadings = [...readingsOf(id).keys()].filter(
      (critId) => !isChecked.has(critId)
    )

    const wrong: { column: string; message: string }[] = []

    if (isRun) {
      const date = textIn(row, "trialDate")

      if (date === "") {
        wrong.push({ column: "trialDate", message: PICK_DATE })
      } else if (pickedInstruments.length > 0) {
        const late = lateOn(date)

        if (late.length > 0) {
          wrong.push({ column: "trialDate", message: notCalibrated(late) })
        }
      }
    }

    const judged = checkedIds.map((critId) => {
      const criterion = criteriaMap.get(critId)
      const reading = gridNumber(readingsCells[critId]?.[id]?.[VALUE])

      const isMet =
        criterion && reading !== undefined
          ? meetsTarget(criterion.target, reading)
          : undefined

      return { critId, criterion, reading, isMet }
    })

    let result: TrialResult

    if (ran === NOT_RUN) {
      result = NOT_RUN
    } else if (
      !isRun ||
      checkedIds.length === 0 ||
      judged.some(({ isMet }) => isMet === undefined)
    ) {
      result = PENDING
    } else if (judged.every(({ isMet }) => isMet === true)) {
      result = PASS
    } else {
      result = FAIL
    }

    const isSafetyCriterion = (criterion: Criterion | undefined) =>
      !criterion || criterion.kind !== "Performance"

    const missed = judged.filter(({ isMet }) => isMet === false)

    const kind: TestKind =
      result === FAIL
        ? missed.some(({ criterion }) => isSafetyCriterion(criterion))
          ? "Safety"
          : "Performance"
        : result === NOT_RUN
          ? judged.some(({ criterion }) => isSafetyCriterion(criterion))
            ? "Safety"
            : "Performance"
          : "Performance"

    const formatNeeded = (
      items: readonly { critId: string; criterion: Criterion | undefined }[]
    ) =>
      items
        .map(({ critId, criterion }) =>
          criterion
            ? `${critId}: ${targetText(criterion.target, criterion.unit)}`
            : critId
        )
        .join("; ")

    const needed =
      result === FAIL
        ? formatNeeded(missed)
        : result === NOT_RUN
          ? formatNeeded(judged)
          : ""

    const found =
      result === FAIL
        ? missed
            .map(({ critId, criterion, reading }) =>
              reading === undefined
                ? critId
                : `${critId}: ${inUnit(reading, criterion?.unit ?? "")}`
            )
            .join("; ")
        : undefined

    const isComplete =
      finished[index]! &&
      wrong.length === 0 &&
      (hasInputs || !isRun) &&
      missingReadings.length === 0 &&
      extraReadings.length === 0

    return {
      id,
      scenario,
      criteria: checkedIds,
      ran,
      result,
      kind,
      needed,
      ...(found !== undefined && { found }),
      missed: isRun
        ? missed.flatMap(({ critId, criterion, reading }) =>
            criterion && reading !== undefined
              ? [
                  {
                    id: critId,
                    reading,
                    target: criterion.target,
                    unit: criterion.unit,
                    isSafety: isSafetyCriterion(criterion),
                  },
                ]
              : []
          )
        : [],
      wrong,
      hasInputs,
      missingReadings,
      extraReadings,
      isComplete,
      isReported: isComplete && result !== PENDING,
    }
  })
}

// Each trial on Fail or Not run, in the order of the table, for the thesis-only gate.
export const failedPocTrials = (records: GateWork["records"]): GateTest[] =>
  pocTrialsOf(records)
    .filter(({ result }) => result === FAIL || result === NOT_RUN)
    .map(({ id, scenario, kind, needed, found }) => ({
      id,
      name: scenario,
      kind,
      needed,
      ...(found !== undefined && { found }),
      screen: TRIAL_LOG,
    }))

// ---- Issues ----

const withIssueScreenRows = (records: GateWork["records"]): TableField => ({
  ...issuesTable,
  columns: issuesTable.columns.map((column) =>
    column.type === "select" && Array.isArray(column.optionsFrom)
      ? {
          ...column,
          options: column.optionsFrom.flatMap(({ tool, ...source }) =>
            tool === undefined
              ? []
              : ownRowOptions([source], records[tool] ?? {})
          ),
        }
      : column
  ),
})

export type PocIssue = {
  id: string
  links: string[]
  impact: string
  namesInspection: boolean
  hasModification: boolean
  hasPassed: boolean
  isClosed: boolean
  // Open, names at least one trial and no inspection, is not Critical, and every trial
  // it names is a Performance trial on Fail or Not run. May also name subsystems.
  waitsForTrial: boolean
}

export function pocIssuesOf(records: GateWork["records"]): PocIssue[] {
  const payload = records[TRIAL_LOG]
  const trialsMap = new Map(pocTrialsOf(records).map((t) => [t.id, t]))

  const inspectionsMap = new Map(
    inspectionStates(records[PRE_TRIAL]).map((state) => [state.id, state])
  )

  const subsystems = new Set(
    tableOf(records[RIG_AND_BOM], architecture.field.key)
      .map((row) => textIn(row, "id"))
      .filter((id) => id !== "")
  )

  const finished = finishedRows(withIssueScreenRows(records), payload)

  return tableOf(payload, issuesTable.key).map((row, index): PocIssue => {
    const links = picksOf(textIn(row, "links"))

    const namedTrials = links.flatMap((id) => {
      const trial = trialsMap.get(id)

      return trial ? [trial] : []
    })

    const namedInspections = links.flatMap((id) => {
      const inspection = inspectionsMap.get(id)

      return inspection ? [inspection] : []
    })

    const allKnown = links.every(
      (id) =>
        trialsMap.has(id) || inspectionsMap.has(id) || subsystems.has(id)
    )

    const hasModification = textIn(row, "modification") !== ""

    const hasPassed =
      row.retested === YES &&
      allKnown &&
      namedTrials.every(({ result }) => result === PASS) &&
      namedInspections.every(({ isSettled }) => isSettled)

    const isClosed =
      finished[index]! &&
      hasModification &&
      hasPassed &&
      row.status === CLOSED

    const impact = textIn(row, "impact")
    const namesInspection = namedInspections.length > 0

    const waitsForTrial =
      !isClosed &&
      namedTrials.length > 0 &&
      !namesInspection &&
      allKnown &&
      impact !== CRITICAL &&
      namedTrials.every(
        ({ kind, result }) =>
          kind === "Performance" && (result === FAIL || result === NOT_RUN)
      )

    return {
      id: textIn(row, "id"),
      links,
      impact,
      namesInspection,
      hasModification,
      hasPassed,
      isClosed,
      waitsForTrial,
    }
  })
}

// Trials on Fail that no issue names. One that was not run needs no issue.
export function trialsWithoutIssue(records: GateWork["records"]): PocTrial[] {
  const named = new Set(pocIssuesOf(records).flatMap(({ links }) => links))

  return pocTrialsOf(records).filter(
    ({ id, result }) => result === FAIL && !named.has(id)
  )
}

// ---- Readings summary & Chart ----

function readingsFootOf(
  trials: readonly PocTrial[],
  criteriaList: readonly Criterion[],
  readingsCells: ReturnType<typeof itemGridOf>["cells"]
) {
  const readings = Map.groupBy(
    trials.flatMap((trial) =>
      trial.ran !== RUN
        ? []
        : [...new Set(trial.criteria)].flatMap((id) => {
            const reading = gridNumber(readingsCells[id]?.[trial.id]?.[VALUE])

            return reading === undefined
              ? []
              : [{ id, value: rounded(reading) }]
          })
    ),
    ({ id }) => id
  )

  const stats = new Map(
    criteriaList.map(({ id }) => {
      const values = (readings.get(id) ?? []).map(({ value }) => value)

      if (values.length === 0) {
        return [id, undefined] as const
      }

      return [
        id,
        {
          average: rounded(
            values.reduce((sum, each) => sum + each, 0) / values.length
          ),
          lowest: rounded(Math.min(...values)),
          highest: rounded(Math.max(...values)),
        },
      ] as const
    })
  )

  const line = (key: "average" | "lowest" | "highest") => ({
    items: Object.fromEntries(
      criteriaList.map(({ id }) => [
        id,
        { [VALUE]: shortNumber(stats.get(id)?.[key]) },
      ])
    ),
  })

  return {
    average: line("average"),
    lowest: line("lowest"),
    highest: line("highest"),
  }
}

const idPrefixOf = (option: string) => option.trim().split(/\s+/)[0] ?? ""

function chartPointsOf(
  payload: JsonObject,
  trials: readonly PocTrial[],
  criteriaList: readonly Criterion[],
  readingsCells: ReturnType<typeof itemGridOf>["cells"]
) {
  const picked = textIn(payload, "chartCriterion")

  const criterion =
    picked === ""
      ? criteriaList[0]
      : criteriaList.find(({ id }) => id === idPrefixOf(picked))

  if (!criterion) {
    return []
  }

  const { comparison, target, upTo } = criterion.target

  const lowest =
    comparison === AT_LEAST || comparison === BETWEEN ? target : undefined

  const highest =
    comparison === AT_MOST ? target : comparison === BETWEEN ? upTo : undefined

  return trials.flatMap((trial) => {
    const reading = gridNumber(readingsCells[criterion.id]?.[trial.id]?.[VALUE])

    return reading === undefined
      ? []
      : [
          {
            trial: trial.id || NOTHING,
            reading: rounded(reading),
            ...(lowest !== undefined && { lowest: rounded(lowest) }),
            ...(highest !== undefined && { highest: rounded(highest) }),
          },
        ]
  })
}

const typedRecords = (
  payload: JsonObject,
  around: Pick<Around, "records">
): GateWork["records"] => ({
  ...around.records,
  [TRIAL_LOG]: payload,
})

export function trialValues(
  payload: JsonObject,
  around: Pick<Around, "records" | "limits">
): JsonObject {
  const records = typedRecords(payload, around)
  const { isCleared, missing } = trialClearance(records)
  const trials = pocTrialsOf(records)
  const issues = pocIssuesOf(records)
  const criteriaList = criteriaListOf(records[PROOF_AND_BOUNDARY])
  const readingsCells = itemGridOf(payload[readingsGrid.key]).cells

  const count = (result: TrialResult) =>
    trials.filter((trial) => trial.result === result).length

  const closedIssues = issues.filter(({ isClosed }) => isClosed).length
  const maxOpen = around.limits.max_open_poc_issues

  return {
    clearance: isCleared ? TRIALS_CLEARED : `${TRIALS_ON_HOLD}. ${missing}`,
    [TRIAL_LOCK]: isCleared ? "" : NOT_CLEARED,
    [trialsTable.key]: trials.map(({ result }) => ({ result })),
    [workedKeyOf({ key: readingsGrid.key })]: {
      cells: {},
      foot: readingsFootOf(trials, criteriaList, readingsCells),
    },
    trialChart: chartPointsOf(payload, trials, criteriaList, readingsCells),
    passed: `${count(PASS)} of ${trials.length}`,
    failed: String(count(FAIL)),
    notRun: String(count(NOT_RUN)),
    issuesClosed: `${closedIssues} of ${issues.length}`,
    issuesOpen: String(issues.length - closedIssues),
    maxOpenIssues: maxOpen === null ? NOT_SET : String(maxOpen),
  }
}

export function trialProblems(
  payload: JsonObject,
  around: Pick<Around, "records">
): FieldError[] {
  const records = typedRecords(payload, around)
  const trials = pocTrialsOf(records)
  const issues = pocIssuesOf(records)
  const { inputIds, inputsOf } = setInputsIn(payload)

  const missingInputs = ({ id, ran, hasInputs }: PocTrial) =>
    ran !== RUN || hasInputs
      ? []
      : inputIds.filter((inputId) => !inputsOf(id).has(inputId))

  return [
    ...trials.flatMap(
      ({ id, wrong, missingReadings, extraReadings }, row) => [
        ...wrong.map((each) => ({ field: trialsTable.key, row, ...each })),
        ...missingInputs(trials[row]!).map((inputId) => ({
          field: inputsSet.key,
          row,
          column: gridCellKey(inputId, VALUE),
          message: TYPE_SET,
        })),
        ...missingReadings.map((critId) => ({
          field: readingsGrid.key,
          row,
          column: gridCellKey(critId, VALUE),
          message: TYPE_MEASURED,
        })),
        ...extraReadings.map((critId) => ({
          field: readingsGrid.key,
          row,
          column: gridCellKey(critId, VALUE),
          message: notCheckedMessage(id, critId),
        })),
      ]
    ),
    ...tableOf(payload, issuesTable.key).flatMap((row, index) => {
      if (row.status !== CLOSED) {
        return []
      }

      const issue = issues[index]!

      const message = !issue.hasModification
        ? SAY_MODIFICATION
        : !issue.hasPassed
          ? RETEST_FIRST
          : undefined

      return message === undefined
        ? []
        : [{ field: issuesTable.key, row: index, column: "status", message }]
    }),
  ]
}
