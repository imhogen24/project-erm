import { rounded } from "@/lib/project-limits"

// Pure functions for reading driving frequencies from a load case's Applied Load /
// Excitation text and checking whether a case's first natural mode sits near one.

// A positive number, either plain digits or comma-grouped thousands (e.g. 1,450 or 1,450.5).
const NUMBER = "(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?"

const HZ = "(?<![A-Za-z])Hz(?![A-Za-z])"

// The number of an ID, such as the 03 of "LD-03 ~20 Hz fan", never starts a range.
const NOT_IN_ID = "(?<!\\p{L}[-–_]?\\d*)"

// Matches frequency ranges first (consumed and ignored) so neither bound is read as a
// standalone driving frequency, then captures any single frequency before "Hz".
const tokenPattern = new RegExp(
  [
    // "between 5 and 200 Hz" or "between 5 Hz and 200 Hz"
    `\\bbetween\\s+${NUMBER}(?:\\s*${HZ})?\\s+and\\s+${NUMBER}\\s*${HZ}`,
    // "0–200 Hz", "0 Hz–200 Hz", "0 Hz to 200 Hz", "10 Hz to 50 Hz", "0~200 Hz", "0…200 Hz", "0−200 Hz"
    `${NOT_IN_ID}${NUMBER}(?:\\s*${HZ})?\\s*(?:[-–—−~…]|\\.\\.|\\bto\\b)\\s*${NUMBER}\\s*${HZ}`,
    // Single frequency: "23.3 Hz", "1,450 Hz", "50Hz"
    `(${NUMBER})\\s*${HZ}`,
  ].join("|"),
  "giu"
)

// Characters immediately before a number that mean it is negative, an ID, or a malformed
// decimal/comma number such as "7,5 Hz" or "−10 Hz".
const refusedBefore = /[\p{L}\p{N}.,_\-–—−]/u

// Finds every single driving frequency (in Hz) in a text. Ranges (such as "0–200 Hz",
// "0 Hz to 200 Hz", "between 5 and 200 Hz", "0~200 Hz"), zero, negative numbers, kHz/MHz,
// IDs and non-thousands comma numbers (such as "7,5 Hz") are ignored.
export function drivingFrequenciesIn(text: string): number[] {
  const found: number[] = []

  for (const match of text.matchAll(tokenPattern)) {
    const [, rawValue] = match

    if (rawValue === undefined) {
      continue
    }

    const index = match.index ?? 0
    const before = index > 0 ? text[index - 1]! : ""

    if (refusedBefore.test(before)) {
      continue
    }

    const value = Number(rawValue.replaceAll(",", ""))

    if (Number.isFinite(value) && value > 0) {
      found.push(rounded(value))
    }
  }

  return found
}

export type NearDrivingFrequency = {
  // The driving frequency from the text (e.g. 23.3).
  frequency: number
  // 1 for the frequency itself, 2 for twice that frequency.
  multiple: 1 | 2
  // The frequency being compared against (frequency * multiple).
  target: number
  // Relative distance |mode - target| / target, rounded.
  distance: number
}

const TOLERANCE = 0.1

// Returns the closest driving frequency (or 2x a driving frequency) within 10% of `mode`,
// or undefined when none is within 10%. Rounds with `rounded` before comparing.
export function nearDrivingFrequency(
  mode: number,
  frequencies: readonly number[]
): NearDrivingFrequency | undefined {
  if (!Number.isFinite(mode) || mode <= 0) {
    return undefined
  }

  let best: NearDrivingFrequency | undefined

  for (const rawFrequency of frequencies) {
    if (!Number.isFinite(rawFrequency) || rawFrequency <= 0) {
      continue
    }

    const frequency = rounded(rawFrequency)

    for (const multiple of [1, 2] as const) {
      const target = rounded(frequency * multiple)
      const distance = rounded(Math.abs(mode - target) / target)

      if (distance > TOLERANCE) {
        continue
      }

      if (
        !best ||
        distance < best.distance ||
        (distance === best.distance &&
          (rounded(Math.abs(mode - target)) <
            rounded(Math.abs(mode - best.target)) ||
            (rounded(Math.abs(mode - target)) ===
              rounded(Math.abs(mode - best.target)) &&
              multiple < best.multiple)))
      ) {
        best = { frequency, multiple, target, distance }
      }
    }
  }

  return best
}
