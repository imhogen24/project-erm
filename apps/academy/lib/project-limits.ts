import { z } from "zod"

import type { ServiceTrack } from "@/db/schema"
import { requiredText } from "@/lib/account-details"

// The limits a supervisor sets for a project, such as its budget cap, which the
// checks of its phases read. A workbook's Document Control tab names them; the
// stage that builds a workbook adds its own here. A new one needs no migration.
export type Limit = {
  key: LimitKey
  name: string
  // GHS goes before the number, any other unit after it.
  unit?: "GHS" | "kg" | "kg/hr" | "%" | "Hz" | "kVA" | "m³/hr" | "m" | "hours" | "h" | "years"
  rule: "at_most" | "at_least" | "below"
  // Null for one the supervisor must set first.
  startsOn: number | null
  // Digits always shown after the point, such as 1 for "2.0".
  decimals?: number
  // The least and the most the supervisor may set. Left out, any number above 0.
  range?: { from: number; to: number }
  // Only whole numbers, such as a number of steps.
  isWhole?: true
  tracks: readonly ServiceTrack[]
}

const limits = {
  budget_cap: {
    name: "Budget cap",
    unit: "GHS",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-PD"],
  },
  max_dry_mass: {
    name: "Maximum dry mass",
    unit: "kg",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-PD"],
  },
  min_safety_factor: {
    name: "Minimum safety factor",
    rule: "at_least",
    startsOn: 2,
    decimals: 1,
    tracks: ["AC-PD"],
  },
  min_believe_score: {
    name: "Minimum Believe score",
    rule: "at_least",
    startsOn: 0.8,
    decimals: 2,
    range: { from: 0.6, to: 1 },
    tracks: ["AC-PD"],
  },
  min_first_mode: {
    name: "Minimum first natural frequency",
    unit: "Hz",
    rule: "at_least",
    startsOn: 30,
    tracks: ["AC-PD"],
  },
  mesh_change_limit: {
    name: "Mesh change limit",
    unit: "%",
    rule: "below",
    startsOn: 5,
    range: { from: 0.1, to: 20 },
    tracks: ["AC-PD"],
  },
  hand_calc_difference_limit: {
    name: "Hand calculation difference limit",
    unit: "%",
    rule: "at_most",
    startsOn: 5,
    range: { from: 0.1, to: 20 },
    tracks: ["AC-PD"],
  },
  prototype_budget_cap: {
    name: "Prototype budget cap",
    unit: "GHS",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-PD"],
  },
  max_build_hours: {
    name: "Maximum build hours",
    unit: "h",
    rule: "at_most",
    startsOn: 50,
    tracks: ["AC-PD"],
  },
  target_pce: {
    name: "Target PCE",
    unit: "%",
    rule: "at_least",
    startsOn: 35,
    range: { from: 1, to: 100 },
    tracks: ["AC-PR-A"],
  },
  min_process_steps: {
    name: "Minimum process steps",
    rule: "at_least",
    startsOn: 8,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-PR-A"],
  },
  target_oee: {
    name: "Target OEE",
    unit: "%",
    rule: "at_least",
    startsOn: 65,
    range: { from: 1, to: 100 },
    tracks: ["AC-PR-A"],
  },
  min_workstations: {
    name: "Minimum workstations",
    rule: "at_least",
    startsOn: 5,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-PR-A"],
  },
  balance_closure_limit: {
    name: "Balance closure limit",
    unit: "%",
    rule: "at_most",
    startsOn: 0.5,
    range: { from: 0.1, to: 5 },
    tracks: ["AC-PR-B"],
  },
  seasonal_margin: {
    name: "Seasonal margin",
    unit: "%",
    rule: "at_least",
    startsOn: 15,
    range: { from: 1, to: 100 },
    tracks: ["AC-PR-B"],
  },
  site_power_supply: {
    name: "Site power supply",
    unit: "kVA",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-PR-B"],
  },
  site_water_supply: {
    name: "Site water supply",
    unit: "m³/hr",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-PR-B"],
  },
  peak_startup_factor: {
    name: "Peak startup factor",
    rule: "at_least",
    startsOn: 1.15,
    range: { from: 1, to: 3 },
    tracks: ["AC-PR-B"],
  },
  water_storage_time: {
    name: "Water storage time",
    unit: "hours",
    rule: "at_least",
    startsOn: 6,
    range: { from: 1, to: 72 },
    tracks: ["AC-PR-B"],
  },
  generator_size_factor: {
    name: "Generator size factor",
    rule: "at_least",
    startsOn: 1.25,
    range: { from: 1, to: 3 },
    tracks: ["AC-PR-B"],
  },
  spare_plc_channels: {
    name: "Spare PLC channels",
    unit: "%",
    rule: "at_least",
    startsOn: 20,
    range: { from: 1, to: 100 },
    tracks: ["AC-PR-B"],
  },
  min_maintenance_clearance: {
    name: "Minimum maintenance clearance",
    unit: "m",
    rule: "at_least",
    startsOn: 1.2,
    range: { from: 0.5, to: 5 },
    tracks: ["AC-PR-A", "AC-PR-B"],
  },
  simulation_error_limit: {
    name: "Simulation error limit",
    unit: "%",
    rule: "at_most",
    startsOn: 5,
    // The sheet demands 5%, so it is only ever made stricter.
    range: { from: 0.1, to: 5 },
    tracks: ["AC-PR-A", "AC-PR-B"],
  },
  target_throughput: {
    name: "Target throughput",
    unit: "kg/hr",
    rule: "at_least",
    startsOn: null,
    tracks: ["AC-PR-A", "AC-PR-B"],
  },
  min_twi_steps: {
    name: "Minimum TWI steps",
    rule: "at_least",
    startsOn: 8,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-PR-A", "AC-PR-B"],
  },
  min_walkthrough_reviews: {
    name: "Minimum walkthrough reviews",
    rule: "at_least",
    startsOn: 1,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-PR-A", "AC-PR-B"],
  },
  min_problems: {
    name: "Minimum problems",
    rule: "at_least",
    startsOn: 3,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_stakeholders: {
    name: "Minimum stakeholders",
    rule: "at_least",
    startsOn: 4,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_research_questions: {
    name: "Minimum research questions",
    rule: "at_least",
    startsOn: 4,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_calibrated_instruments: {
    name: "Minimum calibrated instruments",
    rule: "at_least",
    startsOn: 4,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_field_readings: {
    name: "Minimum field readings",
    rule: "at_least",
    startsOn: 6,
    range: { from: 1, to: 500 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_searches: {
    name: "Minimum searches",
    rule: "at_least",
    startsOn: 4,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_unique_records: {
    name: "Minimum unique records",
    rule: "at_least",
    startsOn: 50,
    range: { from: 1, to: 10_000 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_included_sources: {
    name: "Minimum included sources",
    rule: "at_least",
    startsOn: 8,
    range: { from: 1, to: 200 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_evidence_rows: {
    name: "Minimum evidence rows",
    rule: "at_least",
    startsOn: 6,
    range: { from: 1, to: 200 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_benchmark_options: {
    name: "Minimum options",
    rule: "at_least",
    startsOn: 4,
    range: { from: 4, to: 20 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_benchmark_criteria: {
    name: "Minimum criteria",
    rule: "at_least",
    startsOn: 6,
    range: { from: 3, to: 30 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_feasibility_requirements: {
    name: "Minimum feasibility requirements",
    rule: "at_least",
    startsOn: 6,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_subsystems: {
    name: "Minimum subsystems",
    rule: "at_least",
    startsOn: 5,
    range: { from: 1, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  capex_ceiling: {
    name: "CAPEX ceiling",
    unit: "GHS",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-RD"],
  },
  min_average_trl: {
    name: "Minimum average TRL",
    rule: "at_least",
    startsOn: 4.5,
    range: { from: 1, to: 9 },
    tracks: ["AC-RD"],
  },
  max_payback_years: {
    name: "Maximum payback",
    unit: "years",
    rule: "at_most",
    startsOn: 2,
    range: { from: 0.1, to: 30 },
    tracks: ["AC-RD"],
  },
  min_doe_runs: {
    name: "Minimum DOE runs",
    rule: "at_least",
    startsOn: 8,
    range: { from: 4, to: 200 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  min_replicates: {
    name: "Minimum replicates per run",
    rule: "at_least",
    startsOn: 2,
    range: { from: 1, to: 20 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  max_relative_uncertainty: {
    name: "Maximum relative uncertainty",
    unit: "%",
    rule: "at_most",
    startsOn: 3.5,
    range: { from: 0.1, to: 50 },
    tracks: ["AC-RD"],
  },
  max_poc_budget: {
    name: "Maximum PoC budget",
    unit: "GHS",
    rule: "at_most",
    startsOn: null,
    tracks: ["AC-RD"],
  },
  min_trial_runs: {
    name: "Minimum trial runs",
    rule: "at_least",
    startsOn: 5,
    range: { from: 3, to: 50 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  max_open_poc_issues: {
    name: "Maximum open issues",
    rule: "at_most",
    startsOn: 0,
    range: { from: 0, to: 10 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  target_exit_trl: {
    name: "Target exit TRL",
    rule: "at_least",
    startsOn: 4,
    range: { from: 3, to: 4 },
    isWhole: true,
    tracks: ["AC-RD"],
  },
  sensitivity_shift: {
    name: "Sensitivity shift",
    unit: "%",
    rule: "at_least",
    startsOn: 10,
    range: { from: 1, to: 25 },
    tracks: ["AC-RD"],
  },
} as const satisfies Record<string, Omit<Limit, "key">>

export type LimitKey = keyof typeof limits

// Each limit's value now, null for one that is not set.
export type LimitsNow = Record<LimitKey, number | null>

export const limitRules = {
  at_most: "At most",
  at_least: "At least",
  below: "Below",
} as const satisfies Record<Limit["rule"], string>

export const isLimitKey = (key: string): key is LimitKey =>
  Object.hasOwn(limits, key)

export const limitKeys: readonly LimitKey[] =
  Object.keys(limits).filter(isLimitKey)

export const limitOf = (key: LimitKey): Limit => ({ key, ...limits[key] })

// Each limit as `values` has it, and one that is not there as it starts: an approval
// from before a limit was added kept none.
export const limitsFrom = (
  values: Readonly<Record<string, number | null | undefined>>
): LimitsNow =>
  // SAFETY: limitKeys holds every key of LimitsNow, once.
  Object.fromEntries(
    limitKeys.map((key) => {
      const value = values[key]

      return [key, value === undefined ? limitOf(key).startsOn : value]
    })
  ) as LimitsNow

export const startingLimits: LimitsNow = limitsFrom({})

// The limits of a route, in the order the page lists them.
export const limitsOfRoute = (track: ServiceTrack): Limit[] =>
  limitKeys.flatMap((key) => {
    const limit = limitOf(key)

    return limit.tracks.includes(track) ? limit : []
  })

const MOST_DECIMALS = 6

// Without what adding up decimals leaves behind, such as 57.599999999999994.
export const rounded = (value: number) => Number(value.toFixed(MOST_DECIMALS))

// A number as people read it: "4,200", or "2.0" for a limit with one decimal.
export const numberText = (value: number, decimals = 0) =>
  new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: MOST_DECIMALS,
  }).format(value)

export const NOT_SET = "Not set"

// An amount of what a limit is about, with its unit: "GHS 4,200", "65 kg" or
// "35%".
export function withUnit(
  { unit, decimals }: Pick<Limit, "unit" | "decimals">,
  value: number
): string {
  const text = numberText(value, decimals)

  if (unit === undefined) {
    return text
  }

  switch (unit) {
    case "GHS":
      return `GHS ${text}`
    case "%":
      return `${text}%`
    default:
      return `${text} ${unit}`
  }
}

type Allowed = Pick<Limit, "range" | "isWhole" | "decimals">

// What the dialog says about a number the limit does not take, such as "Enter a number
// from 0.60 to 1."
function wrongLimit({ range, isWhole, decimals }: Allowed): string {
  const number = isWhole ? "a whole number" : "a number"

  return range
    ? `Enter ${number} from ${numberText(range.from, decimals)} to ${numberText(range.to)}.`
    : `Enter ${number} above 0.`
}

export const NO_REASON = "Say why, so the team knows."

const REASON_LENGTH = 500

// 4200, 4,200 or 2.5.
const TYPED_NUMBER = /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/

// The form of a limit's dialog, by its key, checked in the browser and again on the
// server.
export function limitFieldsOf(key: string) {
  const limit: Allowed = isLimitKey(key) ? limitOf(key) : {}
  const wrong = wrongLimit(limit)
  const { range, isWhole } = limit

  return z.object({
    value: z
      .string(wrong)
      .trim()
      .regex(TYPED_NUMBER, wrong)
      .transform((typed) => rounded(Number(typed.replaceAll(",", ""))))
      .pipe(
        z
          .number(wrong)
          .refine(
            (value) =>
              (!isWhole || Number.isInteger(value)) &&
              (range ? value >= range.from && value <= range.to : value > 0),
            wrong
          )
      ),
    reason: requiredText(NO_REASON, REASON_LENGTH),
  })
}

export type LimitFields = z.input<ReturnType<typeof limitFieldsOf>>
