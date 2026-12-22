// A running number that documents take, such as an invoice's. A number is
// formatted from the year it is given in, and the count restarts at 1 each
// year: IMHO-INV26-001, IMHO-INV26-002, then IMHO-INV27-001. Each app names
// its own sequences.
export type Sequence = {
  // What comes before the year, such as "IMHO-INV".
  prefix: string
  // How many digits the count takes, padded with zeros, such as 3 for 001.
  digits: number
}

// The year's two digits a number carries, such as "26" for 2026, in UTC.
export function periodOf(when: Date): string {
  return String(when.getUTCFullYear() % 100).padStart(2, "0")
}

// A sequence's number as people read it, such as IMHO-INV26-002.
export function formatNumber(
  sequence: Sequence,
  period: string,
  count: number
): string {
  return `${sequence.prefix}${period}-${String(count).padStart(sequence.digits, "0")}`
}
