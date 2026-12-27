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
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"
import { naming, problemOf, tooFew } from "@/workbooks/03A/gate"

import { LEAST_LIMITATIONS } from "./columns"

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

// The gate of 03B as far as it is built, for development and tests only. The stage that
// builds its last two screens adds their checks and release rows and makes it the gate.
export const unfinishedGate: Gate = {
  checks: [downtimeIncluded, oeeWorkedOut, limitationsLogged],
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
  ],
  signsFor: { AN: "Time study, OEE and bottleneck numbers" },
}
