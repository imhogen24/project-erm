import { decimalText } from "@/lib/concept-choice"

// The numbers of one parameter from its verified readings, apart from any screen.

export type ParameterNumbers = {
  samples: number
  // The unit of all of them, undefined with none or when they differ.
  unit: string | undefined
  mean: number | undefined
  // The sample standard deviation, which one reading does not have.
  spread: number | undefined
}

// Without the last digits a sum of decimals leaves behind, so a mean of 0.1, 0.2 and 0.3
// is 0.2 and not above it.
const exact = (value: number) => Number(value.toPrecision(12))

export function parameterNumbers(
  readings: readonly { value: number; unit: string }[]
): ParameterNumbers {
  const samples = readings.length
  const units = new Set(readings.map(({ unit }) => unit.trim()))

  const mean = readings.reduce((sum, { value }) => sum + value, 0) / samples

  const squares = readings.reduce(
    (sum, { value }) => sum + (value - mean) ** 2,
    0
  )

  return {
    samples,
    unit: units.size === 1 ? [...units][0] : undefined,
    mean: samples > 0 ? exact(mean) : undefined,
    spread: samples > 1 ? exact(Math.sqrt(squares / (samples - 1))) : undefined,
  }
}

// Both targets count as within. The mean is compared before it is shortened.
export const isWithin = (
  mean: number,
  { min, max }: { min: number; max: number }
) => mean >= min && mean <= max

// From here on a number has no decimals to shorten.
const LARGE = 1e15

// At most two decimals, "-" for none.
export function shortNumber(value: number | undefined): string {
  if (value === undefined) {
    return "-"
  }

  return Math.abs(value) < LARGE
    ? String(Number(decimalText(value, 2)))
    : String(value)
}
