import type { ProcessStep } from "@/lib/process-steps"
import { NON_VALUE_ADDED } from "@/workbooks/03A/columns"

const MOST_WAITS = 3

// The steps without value at which a batch waits longest: three at most, the longest first,
// and equal ones in the order of the process.
export const longestWaitsOf = (steps: readonly ProcessStep[]): ProcessStep[] =>
  steps
    .filter(({ valueClass, wait }) => valueClass === NON_VALUE_ADDED && wait > 0)
    .toSorted((one, other) => other.wait - one.wait)
    .slice(0, MOST_WAITS)
