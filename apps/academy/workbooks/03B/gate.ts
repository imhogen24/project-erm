import { isTooFast } from "@/lib/capacity-screens"
import type { Gate, GateCheck } from "@/lib/gate"
import { percentText } from "@/lib/process-steps"
import {
  amountText,
  isBelowTargetOee,
  leastStations,
  leastStationsText,
  limitationCounts,
  outOfRows,
  targetOeeText,
  timedLine,
  type TimedStation,
} from "@/lib/timed-line"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import { constraintActionsOf, tocFindingsOf } from "@/lib/toc-analysis"
import { naming, problemOf, tooFew } from "@/workbooks/process-parts"

import { LEAST_LIMITATIONS } from "./columns"
import {
  LEAST_ACTIONS,
  LEAST_FINDINGS,
  PRIMARY_BOTTLENECK,
} from "./toc-columns"

const MOST_NAMED = 5

// "No action for TOC-03." Names five at most, then how many more.
function listing(prefix: string, ids: readonly string[]): string[] {
  const more = ids.length - MOST_NAMED
  const named = ids.slice(0, MOST_NAMED).join(", ")

  return ids.length === 0
    ? []
    : [`${prefix} ${named}${more > 0 ? ` and ${more} more` : ""}.`]
}

const idsOf = (
  stations: readonly TimedStation[],
  isWrong: (station: TimedStation) => boolean
) => stations.flatMap((station) => (isWrong(station) ? [station.id] : []))

export const downtimeIncluded: GateCheck = {
  id: "CHK-01",
  check: "Takt worked out and downtime included",
  screen: CAPACITY_BASIS,
  alsoScreens: [TIME_STUDY],
  limits: ["min_workstations"],
  needed: (limits) =>
    `A takt, and at least ${leastStationsText(limits)} workstations, all timed and with their downtime`,
  run: ({ records, limits }) => {
    const { takt, stations } = timedLine(records)
    const minutes = amountText(takt.takt)
    const included = stations.filter(({ hasDowntime }) => hasDowntime).length
    const complete = stations.filter(({ isComplete }) => isComplete).length
    const least = Math.max(leastStations(limits), stations.length)

    return {
      found: `Takt ${minutes}${takt.takt === undefined ? "" : " min"}, ${outOfRows(included, stations.length)} stations include downtime`,
      ...problemOf([
        ...(takt.takt === undefined
          ? ["The takt time is not worked out."]
          : []),
        ...tooFew(
          complete,
          least,
          `Only ${complete} of ${least} workstations are complete.`
        ),
        ...naming(
          "Downtime missing",
          idsOf(stations, ({ hasDowntime }) => hasDowntime === false)
        ),
        ...naming(
          "Not timed",
          idsOf(stations, ({ mean }) => mean === undefined)
        ),
      ]),
    }
  },
}

export const oeeWorkedOut: GateCheck = {
  id: "CHK-02",
  check: "Five trials and OEE for every station",
  screen: TIME_STUDY,
  alsoScreens: [CAPACITY_BASIS],
  limits: ["target_oee"],
  needed: (limits) =>
    `Five trials and an OEE above 0 for every station, no performance above 100%. Target OEE ${targetOeeText(limits)}`,
  run: ({ records, limits }) => {
    const { stations, figures } = timedLine(records)
    const lowest = figures.lowestOee?.value
    const found = `Lowest OEE ${percentText(lowest)}, average ${percentText(figures.averageOee)}`

    const problems = [
      ...(stations.length === 0 ? ["There are no workstations yet."] : []),
      ...naming(
        "Not complete",
        idsOf(
          stations,
          ({ mean, oee }) => mean === undefined || oee === undefined
        )
      ),
      ...naming("Performance above 100%", idsOf(stations, isTooFast)),
      ...naming(
        "OEE is 0",
        idsOf(stations, ({ oee }) => oee === 0)
      ),
    ]

    // The team measures the line as it is, so a low OEE never fails.
    if (
      problems.length === 0 &&
      lowest !== undefined &&
      isBelowTargetOee(lowest, limits)
    ) {
      return {
        found,
        note: `Lowest OEE is below the target of ${targetOeeText(limits)}.`,
      }
    }

    return { found, ...problemOf(problems) }
  },
}

export const limitationsLogged: GateCheck = {
  id: "CHK-03",
  check: "Data limitations logged",
  screen: TIME_STUDY,
  alsoScreens: [CAPACITY_BASIS],
  limits: [],
  needed: () => `At least ${LEAST_LIMITATIONS} limitations, all logged`,
  run: ({ records }) => {
    const { all, finished, logged, notLogged } = limitationCounts(records)

    return {
      found: `${outOfRows(logged, all)} logged`,
      ...problemOf([
        ...tooFew(
          finished,
          LEAST_LIMITATIONS,
          `Only ${finished} of ${LEAST_LIMITATIONS} limitations are complete.`
        ),
        ...naming("Not logged", notLogged),
      ]),
    }
  },
}

export const bottleneckIsolated: GateCheck = {
  id: "CHK-04",
  check: "Main bottleneck isolated from its symptoms",
  screen: TAKT_AND_TOC,
  alsoScreens: [CAPACITY_BASIS, TIME_STUDY],
  limits: [],
  needed: () =>
    `Every station timed, at least ${LEAST_FINDINGS} verified findings, with the primary bottleneck identified`,
  run: ({ records }) => {
    const { stations, figures } = timedLine(records)
    const findings = tocFindingsOf(records)
    const notTimed = idsOf(stations, ({ cycle }) => cycle === undefined)
    const primaryIds = figures.longestCycle?.ids ?? []

    const primarySummary =
      primaryIds.length === 1
        ? `${primaryIds[0]} is the primary bottleneck`
        : primaryIds.length > 1
          ? `${primaryIds.join(", ")} are the primary bottlenecks`
          : "Primary bottleneck not timed yet"

    const primaryNames =
      primaryIds.length <= 1
        ? (primaryIds[0] ?? "")
        : `${primaryIds.slice(0, -1).join(", ")} or ${primaryIds.at(-1)}`

    const namesPrimary = ({
      classification,
      station,
    }: (typeof findings.rows)[number]) =>
      classification === PRIMARY_BOTTLENECK && primaryIds.includes(station)

    // One that names it but misses a cell does not count yet, and is not missing.
    const unfinished = findings.rows
      .filter(namesPrimary)
      .map(({ id }) => id)
      .filter(Boolean)

    const missing =
      unfinished.length > 0
        ? naming("Not complete", unfinished)
        : [`No finding names ${primaryNames} as the primary bottleneck.`]

    const wrongPrimary =
      primaryIds.length === 0
        ? []
        : findings.rows
            .filter(
              ({ classification, station }) =>
                classification === PRIMARY_BOTTLENECK &&
                station !== "" &&
                !primaryIds.includes(station)
            )
            .map(({ id }) => id)
            .filter(Boolean)

    return {
      found: `${primarySummary}, ${outOfRows(findings.verified, findings.all)} verified`,
      ...problemOf([
        ...(stations.length === 0 ? ["There are no workstations yet."] : []),
        ...naming("Not timed", notTimed),
        ...tooFew(
          findings.complete.length,
          LEAST_FINDINGS,
          `Only ${findings.complete.length} of ${LEAST_FINDINGS} findings are complete.`
        ),
        ...naming("Not verified", findings.notVerified.filter(Boolean)),
        ...(primaryIds.length > 0 && !findings.complete.some(namesPrimary)
          ? missing
          : []),
        ...naming("Not the primary station", wrongPrimary),
      ]),
    }
  },
}

export const actionsRouted: GateCheck = {
  id: "CHK-05",
  check: "Every finding has an action",
  screen: CONSTRAINT_REPORT,
  alsoScreens: [TAKT_AND_TOC],
  limits: [],
  needed: () =>
    `At least ${LEAST_ACTIONS} complete actions, covering every finding of P2.3`,
  run: ({ records }) => {
    const actions = constraintActionsOf(records)

    const covered = actions.findingIds.filter((id) =>
      actions.coveredIds.has(id)
    ).length

    const customCount = actions.custom.length

    return {
      found: `${outOfRows(covered, actions.findingIds.length)} findings, ${customCount} ${customCount === 1 ? "custom machine" : "custom machines"}`,
      ...problemOf([
        ...tooFew(
          actions.complete.length,
          LEAST_ACTIONS,
          `Only ${actions.complete.length} of ${LEAST_ACTIONS} actions are complete.`
        ),
        ...listing("No action for", actions.uncovered),
      ]),
    }
  },
}

// The gate PG-2 at the end of P2, from the tab PG-2 Gate Sign-Off of 03B.
export const gate: Gate = {
  checks: [
    downtimeIncluded,
    oeeWorkedOut,
    limitationsLogged,
    bottleneckIsolated,
    actionsRouted,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P2.1 Capacity Basis & Takt Calculation",
      owner: "AN",
    },
    {
      id: "REL-02",
      deliverable: "P2.2 5-Trial Time Study & OEE Model",
      owner: "AN",
    },
    {
      id: "REL-03",
      deliverable: "P2.2 Data Limitations & Variance Log",
      owner: "AN",
    },
    {
      id: "REL-04",
      deliverable: "P2.3 Takt vs. Cycle Chart & TOC Filter",
      owner: "AN",
    },
    {
      id: "REL-05",
      deliverable: "P2.4 Constraint Report",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Constraint report and readiness for P6",
    DE: "Custom machine routing and equipment limits",
    AN: "Time study, OEE and bottleneck numbers",
  },
}
