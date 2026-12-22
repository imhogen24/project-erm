import { defineApp, type AppDefinition } from "@imhogen/engine/app-definition"

import { roles, serviceTracks, type ServiceTrack } from "@/db/schema"
import { requestLayouts, submissionFields } from "@/lib/request-sheet"
import { sequences } from "@/lib/sequences"

// The ERM as the engine reads it: its roles, tracks, workbooks and running
// numbers. The ERM's own modules for the engine's tools load this first
// (server/tools/define-tool.ts, server/tools/registry.ts,
// server/workflow/tracks.ts), so it is in place before a tool is defined.

// The 14 workbooks. A registered tool belongs to one of them, and its workbook
// is read only from here, never from the letters of its id.
export const workbooks = [
  "wb01",
  "wb02",
  "wb03",
  "wb04",
  "wb05",
  "wb06",
  "wb07",
  "wb08",
  "wb09",
  "wb10",
  "wb11",
  "wb12",
  "wb13",
  "wb14",
] as const

export type Workbook = (typeof workbooks)[number]

// A tool for one tier only names it: 1 or 3.
const tierOf = { Tier_1: 1, Tier_3: 3 } as const satisfies Record<
  ServiceTrack,
  number
>

export type Tier = (typeof tierOf)[ServiceTrack]

declare module "@imhogen/engine/register" {
  interface Register {
    workbook: Workbook
    tier: Tier
  }
}

// The columns each track's website form holds, with when it came in.
function requestColumnsOf(track: ServiceTrack): string[] {
  return [
    ...requestLayouts[track].flatMap((group) => group.fields),
    ...submissionFields,
  ].map((field) => field.column)
}

export const ermApp = {
  roles,
  tracks: serviceTracks,
  tierOf,
  workbooks,
  sequences,
  requestColumns: {
    Tier_1: requestColumnsOf("Tier_1"),
    Tier_3: requestColumnsOf("Tier_3"),
  },
} satisfies AppDefinition

defineApp(ermApp)
