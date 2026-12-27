import type { JsonObject, ServiceTrack } from "@/db/schema"
import type { CarriedResult } from "@/lib/carried-result"
import { routes, type Phase } from "@/lib/project-routes"
import { allResults } from "@/workbooks/results"

// What the approved work of one phase gives that can start a linked project: a pure
// function of the phase's records by their screen's ID, in the order of the screen.
export type ResultsOf = (work: {
  // The title of the project it is in.
  project: string
  phase: Phase
  records: Readonly<Record<string, JsonObject | undefined>>
}) => CarriedResult[]

export const resultsIn = (workbook: Phase["workbook"]): ResultsOf | undefined =>
  allResults[workbook]

type Lookup = typeof resultsIn

// The phases of a route whose workbook has results registered.
export const phasesWithResults = (
  track: ServiceTrack,
  lookup: Lookup = resultsIn
): Phase[] => routes[track].phases.filter(({ workbook }) => lookup(workbook))

// Whether a project on this route has the page Linked projects.
export const hasLinkedPage = (track: ServiceTrack, lookup?: Lookup) =>
  phasesWithResults(track, lookup).length > 0
