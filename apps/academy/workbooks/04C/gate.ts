import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { counted } from "@/lib/process-map"
import { SEARCH_STRATEGY, SOURCE_SCREENING } from "@/lib/tool-id"

import { leastOf, settledCheck } from "../settled-tables"
import { leastUnique, screeningCounts, searchTotals } from "./record-counts"
import { reviews, searches } from "./search-tables"
import { PENDING, sources, sourceStates } from "./source-table"

type Problem = { problem?: string }

const firstOf = (...problems: Problem[]): Problem =>
  problems.find(({ problem }) => problem !== undefined) ?? {}

const settled = settledCheck({
  id: "CHK-01",
  check: "Searches run and review limits locked",
  screen: SEARCH_STRATEGY,
  tables: [reviews, searches],
})

export const searchesRun: GateCheck = {
  ...settled,
  limits: [...settled.limits, "min_unique_records"],
  needed: (limits) =>
    `${settled.needed(limits)}, ${counted(leastUnique(limits), "unique record")}`,
  run: (work) => {
    const { found, problem } = settled.run(work)
    const { unique } = searchTotals(work.records[SEARCH_STRATEGY])
    const least = leastUnique(work.limits)

    return {
      found: `${found}, ${counted(unique, "unique record")}`,
      ...firstOf(
        { problem },
        unique < least
          ? {
              problem: `Only ${unique} of ${least} unique records. Search more, or widen a search.`,
            }
          : {}
      ),
    }
  },
}

function sumProblem(unaccounted: number | undefined): Problem {
  if (unaccounted === undefined) {
    return {
      problem: "Fill in how many records were dropped by title or abstract.",
    }
  }

  if (unaccounted === 0) {
    return {}
  }

  const isOne = Math.abs(unaccounted) === 1

  const says =
    unaccounted > 0
      ? `${counted(unaccounted, "record")} ${isOne ? "is" : "are"} neither dropped nor listed`
      : `${-unaccounted} more ${isOne ? "record is" : "records are"} dropped or listed than were found`

  return { problem: `The counts do not add up: ${says}.` }
}

const unfinished = (states: ReturnType<typeof sourceStates>) =>
  namedProblem(
    "Not complete yet",
    states.flatMap(({ id, isFinished }) => (isFinished ? [] : [id]))
  )

export const countsAddUp: GateCheck = {
  id: "CHK-02",
  check: "Screening counts add up",
  screen: SOURCE_SCREENING,
  alsoScreens: [SEARCH_STRATEGY],
  limits: [],
  needed: () => "Every record dropped or listed, 0 not accounted for",
  run: ({ records }) => {
    const counts = screeningCounts(records)
    const { found, unique, readInFull, included, unaccounted } = counts
    const sum = sumProblem(unaccounted)

    return {
      found: `${found} found, ${unique} unique, ${readInFull} read in full, ${included} included`,
      ...firstOf(
        unaccounted === undefined ? sum : {},
        unfinished(sourceStates(records[SOURCE_SCREENING])),
        sum
      ),
    }
  },
}

export const sourcesIncluded: GateCheck = {
  id: "CHK-03",
  check: "Enough sources included",
  screen: SOURCE_SCREENING,
  limits: ["min_included_sources"],
  needed: (limits) =>
    `At least ${leastOf(sources, limits)} included, 0 pending`,
  run: ({ records, limits }) => {
    const states = sourceStates(records[SOURCE_SCREENING])
    const { included, excluded, pending } = screeningCounts(records)
    const least = leastOf(sources, limits)

    return {
      found: `${included} included, ${excluded} excluded, ${pending} pending`,
      ...firstOf(
        unfinished(states),
        namedProblem(
          "Still pending",
          states.flatMap(({ id, stage }) => (stage === PENDING ? [id] : []))
        ),
        included < least
          ? { problem: `Only ${included} of ${least} sources are included.` }
          : {}
      ),
    }
  },
}

// The gate RG-3, for development and tests until P3.3 and P3.4 are built. The issue that
// builds them makes it `gate`.
export const unfinishedGate: Gate = {
  checks: [searchesRun, countsAddUp, sourcesIncluded],
  releases: [
    {
      id: "REL-01",
      deliverable: "P3.1 PRISMA Search Strategy & Query Log",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P3.2 Traceable Source Register & PRISMA Funnel",
      owner: "DE",
    },
  ],
  signsFor: {
    DE: "PRISMA search, screening and synthesis",
    AN: "Quantitative metrics and prior art",
    PL: "Report and gap routing",
  },
}
