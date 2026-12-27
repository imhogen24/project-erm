import type {
  CarriedFact,
  CarriedRequirement,
  CarriedResult,
  CarriedTarget,
} from "@/lib/carried-result"
import { phaseTitle } from "@/lib/project-routes"
import type { ResultsOf } from "@/lib/results"
import { AT_LEAST } from "@/lib/spec-lists"
import { amountText, numberIn, timedLine } from "@/lib/timed-line"
import {
  constraintActionsOf,
  stationLabel,
  tocFindingsOf,
} from "@/lib/toc-analysis"
import { CAPACITY_BASIS } from "@/lib/tool-id"

// Ends in one full stop, whether or not the person typed it.
const sentence = (text: string) => `${text.replace(/[.\s]+$/, "")}.`

// One result for each complete debottlenecking action on P2.4 routed to AC-PD (Custom
// Equip), in the order of the actions table: a product design project designs it.
export const results: ResultsOf = ({ project, phase, records }) => {
  const basis = records[CAPACITY_BASIS]
  const batch = numberIn(basis, "batch")
  const throughput = numberIn(basis, "throughput")
  const { takt, stations } = timedLine(records)
  const stationById = new Map(stations.map((station) => [station.id, station]))
  const findings = tocFindingsOf(records)

  const findingById = new Map(
    findings.rows.flatMap((row) =>
      row.id !== "" ? [[row.id, row] as const] : []
    )
  )

  const { custom } = constraintActionsOf(records)

  return custom.flatMap((action): CarriedResult[] => {
    if (!action.id || !action.machine || !action.intervention) {
      return []
    }

    const finding = findingById.get(action.finding)
    const station = finding ? stationById.get(finding.station) : undefined
    const name = action.machine
    const duty = action.intervention
    const stationName = station ? stationLabel(station) : undefined

    const facts: CarriedFact[] = [
      ...(stationName
        ? [{ key: "station", label: "Station", value: stationName }]
        : []),
      ...(finding?.phenomenon
        ? [
            {
              key: "phenomenon",
              label: "Observed phenomenon",
              value: finding.phenomenon,
            },
          ]
        : []),
      ...(finding?.rootCause
        ? [{ key: "rootCause", label: "Root cause", value: finding.rootCause }]
        : []),
      ...(finding?.classification
        ? [
            {
              key: "classification",
              label: "Classification",
              value: finding.classification,
            },
          ]
        : []),
      ...(station?.cycle !== undefined
        ? [
            {
              key: "cycle",
              label: "Effective cycle",
              value: station.cycle,
              unit: "min",
            },
          ]
        : []),
      ...(takt.takt !== undefined
        ? [{ key: "takt", label: "Takt time", value: takt.takt, unit: "min" }]
        : []),
      ...(batch !== undefined && batch > 0
        ? [{ key: "batch", label: "Batch size", value: batch, unit: "kg" }]
        : []),
      ...(throughput !== undefined && throughput > 0
        ? [
            {
              key: "throughput",
              label: "Target throughput",
              value: throughput,
              unit: "kg/hr",
            },
          ]
        : []),
      ...(finding?.gain !== undefined
        ? [
            {
              key: "gain",
              label: "Expected gain",
              value: finding.gain,
              unit: "kg/hr",
            },
          ]
        : []),
    ]

    const requirements: CarriedRequirement[] = [
      { statement: sentence(`Meet the design duty: ${duty}`), priority: "F" },
      ...(batch !== undefined && batch > 0 && takt.takt !== undefined
        ? [
            {
              statement: `Finish a batch of ${amountText(batch)} kg within ${amountText(takt.takt)} min, setup and downtime included.`,
              priority: "F" as const,
            },
          ]
        : []),
    ]

    const targets: CarriedTarget[] =
      throughput !== undefined && throughput > 0
        ? [
            {
              property: "Pr1 Function",
              parameter: "Throughput",
              comparison: AT_LEAST,
              target: throughput,
              unit: "kg/hr",
              priority: "F",
            },
          ]
        : []

    return [
      {
        id: action.id,
        name,
        duty,
        track: "AC-PD",
        problemStatement: [
          `The line "${project}" needs a custom machine: ${sentence(name)}`,
          ...(finding?.rootCause ? [sentence(finding.rootCause)] : []),
        ].join(" "),
        background: [
          `Custom machine ${action.id} of "${project}", from ${phaseTitle(phase)}.`,
          ...(stationName &&
          station?.cycle !== undefined &&
          takt.takt !== undefined
            ? [
                `${stationName} takes ${amountText(station.cycle)} min for a batch, and the line allows ${amountText(takt.takt)} min.`,
              ]
            : []),
        ].join(" "),
        facts,
        requirements,
        targets,
      },
    ]
  })
}
