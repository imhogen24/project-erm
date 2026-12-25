import { z } from "zod"

// How long a person's full name may be. Each app sets its own.
export type NameRules = {
  min: number
  // Left out, there is no longest name.
  max?: number
  // Shown when the name is missing or shorter than `min`.
  tooShort: string
}

// The check of a full name, trimmed first. The sign-up form and the server run
// the same one.
export function personName({ min, max, tooShort }: NameRules) {
  const name = z.string(tooShort).trim().min(min, tooShort)

  return max === undefined
    ? name
    : name.max(max, `Use at most ${max} characters.`)
}
