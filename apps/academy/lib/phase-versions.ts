// Which kept versions of a phase its page lists as earlier ones, as pure
// functions. The page of a version and its screens ask the same.

type Phase = {
  // The number in force, or the one being changed.
  version: number
  // Whether the phase is open, or in review, for a change that replaced it.
  isChanging: boolean
}

// A version put back in force is kept too, but it is no earlier one: the phase's
// own page shows it.
export const isEarlier = (
  number: number,
  { version, isChanging }: Phase
): boolean => number < version || (isChanging && number === version)

// The number in an address, as "1". Undefined for any other text, also "01".
export const versionNumber = (text: string): number | undefined =>
  /^[1-9]\d{0,8}$/.test(text) ? Number(text) : undefined
