import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { rounded } from "@/lib/project-limits"

// The equations a team can pick for a calculation, each with its inputs, its unit, what
// its result is checked against, and the arithmetic. How to add one is in
// docs/ACADEMY_STUDIOS/_.md, "How to add an equation". The screen, its sums, its rules
// and G-3.4 all follow from this list.

export const SAFETY_FACTOR = "Safety factor"

export const AT_MOST = "At most"

export const AT_LEAST = "At least"

export const checks = [SAFETY_FACTOR, AT_MOST, AT_LEAST] as const

export type Check = (typeof checks)[number]

// What the limit of each check is called.
export const limitNames = {
  [SAFETY_FACTOR]: "Allowable",
  [AT_MOST]: "At most",
  [AT_LEAST]: "At least",
} as const satisfies Record<Check, string>

// Every number an equation may ask for, in the order a card shows them. Two equations
// that share one, such as Diameter, share the cell. All are above 0, but the one that
// may be 0.
const inputs = {
  diameter: { label: "Diameter (mm)" },
  power: { label: "Power (W)" },
  torque: { label: "Torque (N·m)" },
  bendingMoment: { label: "Bending moment (N·m)" },
  shellRadius: { label: "Shell inner radius (mm)" },
  drumRadius: { label: "Drum radius (mm)" },
  runout: { label: "Runout (mm)", mayBeZero: true },
  targetClearance: { label: "Target clearance (mm)" },
  load: { label: "Load (N)" },
  span: { label: "Span (mm)" },
  modulus: { label: "Elastic modulus E (GPa)" },
  secondMoment: { label: "Second moment of area I (mm⁴)" },
  restoringMoment: { label: "Restoring moment (N·m)" },
  overturningMoment: { label: "Overturning moment (N·m)" },
  dynamicRating: { label: "Dynamic rating C (kN)" },
  bearingLoad: { label: "Bearing load P (kN)" },
  speed: { label: "Speed (rpm)" },
} as const satisfies Record<string, { label: string; mayBeZero?: true }>

type InputKey = keyof typeof inputs

const aboveZero = z.number().positive().optional().catch(undefined)

const zeroOrMore = z.number().min(0).optional().catch(undefined)

// The number a cell holds, or nothing while it is empty or cannot be right.
export const positiveIn = (row: JsonObject, key: string) =>
  aboveZero.parse(row[key])

// `solve` gives nothing while an input is missing. `isImpossible` is for inputs that no
// limit can make right.
export type Solved = { value: number; isImpossible: boolean }

export type Equation = {
  name: string
  inputs: readonly InputKey[]
  // Of the result, "" for none.
  unit: string
  check: Check
  // Its result is a safety factor itself, so there is nothing to allow.
  hasNoLimit?: true
  // What the limit is of, where the unit alone does not say it.
  limitUnit?: string
  solve: (row: JsonObject) => Solved | undefined
}

function equation<Key extends InputKey>({
  result,
  isImpossible = () => false,
  ...rest
}: Omit<Equation, "solve" | "inputs"> & {
  inputs: readonly Key[]
  // The inputs come as they are typed, in the units of their labels.
  result: (given: Record<Key, number>) => number
  isImpossible?: (given: Record<Key, number>) => boolean
}): Equation {
  return {
    ...rest,
    solve: (row) => {
      const given: Partial<Record<Key, number>> = {}

      for (const key of rest.inputs) {
        const value =
          "mayBeZero" in inputs[key]
            ? zeroOrMore.parse(row[key])
            : positiveIn(row, key)

        if (value === undefined) {
          return undefined
        }

        given[key] = value
      }

      // SAFETY: the loop above filled in every key or returned.
      const all = given as Record<Key, number>
      const value = result(all)

      return Number.isFinite(value)
        ? { value, isImpossible: isImpossible(all) }
        : undefined
    },
  }
}

const perSecond = (rpm: number) => rpm / 60

const metres = (mm: number) => mm / 1000

// N·m to N·mm, which over mm³ is MPa.
const newtonMillimetres = (newtonMetres: number) => newtonMetres * 1000

// The smallest gap, with the runout taken off.
const clearanceOf = ({
  shellRadius,
  drumRadius,
  runout,
}: Record<"shellRadius" | "drumRadius" | "runout", number>) =>
  rounded(shellRadius - drumRadius - runout)

export const equations: readonly Equation[] = [
  equation({
    name: "Surface speed, V = π·D·N / 60",
    inputs: ["diameter", "speed"],
    unit: "m/s",
    check: AT_MOST,
    result: ({ diameter, speed }) =>
      Math.PI * metres(diameter) * perSecond(speed),
  }),
  equation({
    name: "Shaft torque, T = P / (2π·N / 60)",
    inputs: ["power", "speed"],
    unit: "N·m",
    check: SAFETY_FACTOR,
    result: ({ power, speed }) => power / (2 * Math.PI * perSecond(speed)),
  }),
  equation({
    name: "Torsional stress in a solid shaft, τ = T·r / J",
    inputs: ["torque", "diameter"],
    unit: "MPa",
    check: SAFETY_FACTOR,
    // J = π·d⁴ / 32 and r = d / 2.
    result: ({ torque, diameter }) =>
      (16 * newtonMillimetres(torque)) / (Math.PI * diameter ** 3),
  }),
  equation({
    name: "Bending stress in a solid shaft, σ = M·c / I",
    inputs: ["bendingMoment", "diameter"],
    unit: "MPa",
    check: SAFETY_FACTOR,
    // I = π·d⁴ / 64 and c = d / 2.
    result: ({ bendingMoment, diameter }) =>
      (32 * newtonMillimetres(bendingMoment)) / (Math.PI * diameter ** 3),
  }),
  equation({
    name: "Radial clearance, c = R_shell − R_drum − runout",
    inputs: ["shellRadius", "drumRadius", "runout", "targetClearance"],
    unit: "mm",
    limitUnit: "mm from the target",
    check: AT_MOST,
    // How far the smallest gap is from the wanted one.
    result: (given) => Math.abs(clearanceOf(given) - given.targetClearance),
    // The drum touches the shell.
    isImpossible: (given) => clearanceOf(given) <= 0,
  }),
  equation({
    name: "Beam deflection at mid-span, δ = P·L³ / (48·E·I)",
    inputs: ["load", "span", "modulus", "secondMoment"],
    unit: "mm",
    check: AT_MOST,
    // GPa to MPa, so all is in N and mm.
    result: ({ load, span, modulus, secondMoment }) =>
      (load * span ** 3) / (48 * modulus * 1000 * secondMoment),
  }),
  equation({
    name: "Tipping stability, SF = M_restoring / M_overturning",
    inputs: ["restoringMoment", "overturningMoment"],
    unit: "",
    check: SAFETY_FACTOR,
    hasNoLimit: true,
    result: ({ restoringMoment, overturningMoment }) =>
      restoringMoment / overturningMoment,
  }),
  equation({
    name: "Bearing life, L10 = (C / P)³·10⁶ / (60·N·1000)",
    inputs: ["dynamicRating", "bearingLoad", "speed"],
    unit: "k-hrs",
    check: AT_LEAST,
    result: ({ dynamicRating, bearingLoad, speed }) =>
      ((dynamicRating / bearingLoad) ** 3 * 1e6) / (60 * speed * 1000),
  }),
]

// For anything the list does not have: the team types the equation, its result, the unit
// and how it is checked.
export const OWN = "Own calculation"

export const ownCells = {
  equation: "ownEquation",
  result: "ownResult",
  unit: "ownUnit",
  check: "ownCheck",
} as const

export const equationNames = [...equations.map(({ name }) => name), OWN]

export const equationNamed = (name: JsonValue | undefined) =>
  equations.find((each) => each.name === name)

// Each input as a cell of the screen, with the equations that use it.
export const inputCells = Object.entries(inputs).map(([key, input]) => ({
  key,
  label: input.label,
  mayBeZero: "mayBeZero" in input,
  usedBy: equations.flatMap((each) =>
    each.inputs.some((used) => used === key) ? [each.name] : []
  ),
}))

export const withLimit = [
  ...equations.flatMap(({ name, hasNoLimit }) => (hasNoLimit ? [] : [name])),
  OWN,
]

// "Allowable (MPa)", by the equation.
export const limitLabels = Object.fromEntries(
  equations.flatMap(({ name, check, unit, limitUnit = unit, hasNoLimit }) =>
    hasNoLimit ? [] : [[name, `${limitNames[check]} (${limitUnit})`]]
  )
)
