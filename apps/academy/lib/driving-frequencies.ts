import { rounded } from "@/lib/project-limits"

// Pure functions for reading driving frequencies from a load case's Applied Load /
// Excitation text and checking whether a case's first natural mode sits near one.

// Matches a number right before "Hz" (not kHz/MHz), with an optional leading range bound
// such as "0–200 Hz", "0-200 Hz", "0..200 Hz" or "0 to 200 Hz".
const frequencyPattern =
  /(?:(\d+(?:\.\d+)?)\s*(?:[-–—]|\.\.|\bto\b)\s*)?(\d+(?:\.\d+)?)\s*(?<![A-Za-z])Hz(?![A-Za-z])/gi

// Finds every single driving frequency (in Hz) in a text. Ranges such as "0–200 Hz" or
// "0 to 200 Hz" are ignored, as are zero, negative numbers and numbers attached to an ID.
export function drivingFrequenciesIn(text: string): number[] {
  const found: number[] = []

  for (const match of text.matchAll(frequencyPattern)) {
    const [, rangeStart, rawValue] = match

    if (rangeStart !== undefined || rawValue === undefined) {
      continue
    }

    const index = match.index ?? 0
    const before = index > 0 ? text[index - 1]! : ""

    if (/[\p{L}\p{N}._-]/u.test(before)) {
      continue
    }

    const value = Number(rawValue)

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
