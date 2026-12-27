import type { FactRow } from "@/lib/carried-changes"

// What a project was started from, as whoever is on it sees it.
export type OriginView = {
  source: {
    title: string
    code: string
    // Only for someone with a role on it.
    path?: string
  }
  result: { id: string; name: string }
  // Such as "P4 Equipment and utilities".
  phase: string
  version: number
  started: { at: Date; by: string }
  facts: FactRow[]
  // Whether a fact is another one now.
  hasChanged: boolean
  // What became of the result in the source since, when that is anything.
  note?: string
}
