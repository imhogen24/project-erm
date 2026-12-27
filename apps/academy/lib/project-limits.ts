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
  unit?: "GHS" | "kg"
  rule: "at_most" | "at_least"
  // Null for one the supervisor must set first.
  startsOn: number | null
  // Digits always shown after the point, such as 1 for "2.0".
  decimals?: number
  // The least and the most it can be set to, for one that is only a number in a range.
  range?: { from: number; to: number }
  // Set for one that is a whole number in a range, such as a number of rows.
  whole?: { from: number; to: number }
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
  min_problems: {
    name: "Minimum problems",
    rule: "at_least",
    startsOn: 3,
    whole: { from: 1, to: 50 },
    tracks: ["AC-RD"],
  },
  min_stakeholders: {
    name: "Minimum stakeholders",
    rule: "at_least",
    startsOn: 4,
    whole: { from: 1, to: 50 },
    tracks: ["AC-RD"],
  },
} as const satisfies Record<string, Omit<Limit, "key">>

export type LimitKey = keyof typeof limits

// Each limit's value now, null for one that is not set.
export type LimitsNow = Record<LimitKey, number | null>

export const limitRules = {
  at_most: "At most",
  at_least: "At least",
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

// An amount of what a limit is about, with its unit: "GHS 4,200" or "65 kg".
export function withUnit(
  { unit, decimals }: Pick<Limit, "unit" | "decimals">,
  value: number
): string {
  const text = numberText(value, decimals)

  if (unit === undefined) {
    return text
  }

  return unit === "GHS" ? `GHS ${text}` : `${text} ${unit}`
}

export const WRONG_LIMIT = "Enter a number above 0."

export const NO_REASON = "Say why, so the team knows."

const REASON_LENGTH = 500

// 4200, 4,200 or 2.5.
const TYPED_NUMBER = /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/

// What a limit refuses with: "Enter a number from 0.60 to 1.", "Enter a whole number
// from 1 to 50.", or above 0 for one with no range.
function wrongLimit({ range, whole, decimals }: Bounds): string {
  if (whole) {
    return `Enter a whole number from ${whole.from} to ${whole.to}.`
  }

  return range
    ? `Enter a number from ${numberText(range.from, decimals)} to ${numberText(range.to)}.`
    : WRONG_LIMIT
}

type Bounds = Pick<Limit, "range" | "whole" | "decimals">

function fieldsWithin(limit: Bounds) {
  const wrong = wrongLimit(limit)
  const { from = 0, to = Infinity } = limit.whole ?? limit.range ?? {}

  return z.object({
    value: z
      .string(wrong)
      .trim()
      .regex(TYPED_NUMBER, wrong)
      .transform((typed) => rounded(Number(typed.replaceAll(",", ""))))
      .pipe(
        z
          .number(wrong)
          .positive(wrong)
          .refine((value) => value >= from && value <= to, wrong)
          .refine((value) => !limit.whole || Number.isInteger(value), wrong)
      ),
    reason: requiredText(NO_REASON, REASON_LENGTH),
  })
}

// The dialog's form, checked in the browser and again on the server.
export const limitFields = fieldsWithin({})

// The same form for one limit, which may take only numbers in its range.
export const limitFieldsOf = (key: string): typeof limitFields =>
  isLimitKey(key) ? fieldsWithin(limitOf(key)) : limitFields

export type LimitFields = z.input<typeof limitFields>
