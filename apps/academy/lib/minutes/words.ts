import type { MinutesState } from "@/db/minutes-lists"

export const minutesStateNames = {
  draft: "Draft",
  finalized: "Finalized",
  approved: "Approved",
} as const satisfies Record<MinutesState, string>

export const NOT_LOADED = "It could not be loaded. Try again."
