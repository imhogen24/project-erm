import type { ServiceTrack } from "@/db/schema"
import { openTracks } from "@/lib/project-routes"
import { resultsIn } from "@/lib/results"
import { whyNotLinked } from "@/server/phases/read-road"

// What decides whether a result can start, beside the project itself. A test gives its
// own, such as results of a workbook that is not built yet.
export type LinkRules = {
  // The routes a new project may take.
  open: readonly ServiceTrack[]
  resultsIn: typeof resultsIn
  // Why a bad result keeps the source from feeding another project.
  whyNotLinked: typeof whyNotLinked
}

export const linkRules: LinkRules = {
  open: openTracks,
  resultsIn,
  whyNotLinked,
}
