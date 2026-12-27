import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { isFinished } from "@/lib/process-map"
import {
  limitOf,
  numberText,
  rounded,
  startingLimits,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import {
  BUSINESS_NVA,
  NON_VALUE_ADDED,
  stepColumns,
  VALUE_ADDED,
} from "@/workbooks/03A/columns"

// The steps of a process and what they add up to: on P1.3 as it is typed, in the check
// CHK-03 and the baseline of P1.4, and for the later phases once 03A is approved
// (server/phases/approved-steps.ts).

export const valueClasses = [
  VALUE_ADDED,
  BUSINESS_NVA,
  NON_VALUE_ADDED,
] as const

export type ValueClass = (typeof valueClasses)[number]

export type ProcessStep = {
  id: string
  stage: string
  description: string
  stepType: string
  inputsOutputs: string
  equipment: string
  // In minutes.
  cycle: number
  wait: number
  valueClass: ValueClass
}

const text = z.string().catch("")

const finishedStep: z.ZodType<ProcessStep> = z.object({
  id: text,
  stage: text,
  description: text,
  stepType: text,
  inputsOutputs: text,
  equipment: text,
  cycle: z.number(),
  wait: z.number(),
  valueClass: z.enum(valueClasses),
})

// The finished steps in their order. An unfinished one is left out of every number.
export const stepsOf = (payload: JsonObject | undefined): ProcessStep[] =>
  tableOf(payload, "steps")
    .filter((row) => isFinished(stepColumns, row))
    .map((row) => finishedStep.parse(row))

export type StepFigures = {
  steps: number
  va: number
  bnva: number
  nva: number
  // Minutes.
  vaCycle: number
  cycle: number
  wait: number
  leadTime: number
  // In percent. Left out without a finished step, and the PCE also while every time
  // is 0.
  nvaShare?: number
  pce?: number
}

const sumOf = (values: readonly number[]) =>
  rounded(values.reduce((sum, value) => sum + value, 0))

const percentOf = (part: number, whole: number) =>
  whole > 0 ? rounded((part / whole) * 100) : undefined

export function figuresOf(steps: readonly ProcessStep[]): StepFigures {
  const of = (valueClass: ValueClass) =>
    steps.filter((step) => step.valueClass === valueClass)

  const cycleOf = (some: readonly ProcessStep[]) =>
    sumOf(some.map(({ cycle }) => cycle))

  const cycle = cycleOf(steps)
  const wait = sumOf(steps.map((step) => step.wait))
  const leadTime = rounded(cycle + wait)
  const vaCycle = cycleOf(of(VALUE_ADDED))
  const nva = of(NON_VALUE_ADDED).length

  return {
    steps: steps.length,
    va: of(VALUE_ADDED).length,
    bnva: of(BUSINESS_NVA).length,
    nva,
    vaCycle,
    cycle,
    wait,
    leadTime,
    nvaShare: percentOf(nva, steps.length),
    pce: percentOf(vaCycle, leadTime),
  }
}

const NOTHING = "-"

const oneDecimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

const twoDecimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

// "29.1%", or "-" without one.
export const percentText = (percent: number | undefined) =>
  percent === undefined ? NOTHING : `${oneDecimal.format(percent)}%`

// A limit of this route always has a value, as it starts on one.
export const targetPce = ({ target_pce }: LimitsNow) =>
  target_pce ?? startingLimits.target_pce ?? 0

export const leastSteps = ({ min_process_steps }: LimitsNow) =>
  min_process_steps ?? startingLimits.min_process_steps ?? 0

// "35%".
export const targetText = (limits: LimitsNow) =>
  withUnit(limitOf("target_pce"), targetPce(limits))

export const leastStepsText = (limits: LimitsNow) =>
  numberText(leastSteps(limits))

export const isBelowTarget = (pce: number, limits: LimitsNow) =>
  rounded(pce) < targetPce(limits)

function againstTarget(pce: number | undefined, limits: LimitsNow) {
  if (pce === undefined) {
    return NOTHING
  }

  return isBelowTarget(pce, limits)
    ? "Below target, improve in P2"
    : "On target"
}

// The box Process cycle efficiency.
export function stepTotals(payload: JsonObject, limits: LimitsNow): JsonObject {
  const figures = figuresOf(stepsOf(payload))

  return {
    totalSteps: String(figures.steps),
    vaSteps: String(figures.va),
    bnvaSteps: String(figures.bnva),
    nvaSteps: String(figures.nva),
    nvaShare: percentText(figures.nvaShare),
    vaCycle: twoDecimals.format(figures.vaCycle),
    totalCycle: twoDecimals.format(figures.cycle),
    totalWait: twoDecimals.format(figures.wait),
    leadTime: twoDecimals.format(figures.leadTime),
    pce: percentText(figures.pce),
    targetPce: targetText(limits),
    pceAgainstTarget: againstTarget(figures.pce, limits),
  }
}

const NEGATIVE = "Enter 0 or more minutes."

// What is wrong beyond the cells' own rules: a time below 0, and fewer steps than the
// project's limit.
export function stepProblems(
  payload: JsonObject,
  limits: LimitsNow
): FieldError[] {
  const rows = tableOf(payload, "steps")

  const negative = rows.flatMap((row, index) =>
    ["cycle", "wait"].flatMap((column) =>
      z.number().negative().safeParse(row[column]).success
        ? [{ field: "steps", row: index, column, message: NEGATIVE }]
        : []
    )
  )

  return rows.length < leastSteps(limits)
    ? [
        {
          field: "steps",
          message: `Add at least ${leastStepsText(limits)} steps.`,
        },
        ...negative,
      ]
    : negative
}
