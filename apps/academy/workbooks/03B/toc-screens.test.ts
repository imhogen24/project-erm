import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ChartDrawing } from "@imhogen/engine/fields/chart"
import { withLive } from "@imhogen/engine/fields/with-live"
import { sectionsOf, type Section } from "@imhogen/engine/pdf/record-document"
import { validateRecord } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"

import "@/lib/tools"

import { readCarried, toStore } from "@/lib/carried-result"
import { tableOf, type GateWork } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { routes } from "@/lib/project-routes"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "@/scripts/db/sample-capacity"

import { actionsRouted, bottleneckIsolated, gate } from "./gate"
import { results } from "./results"
import { taktAndToc } from "./takt-and-toc"
import {
  BELOW_NEEDED_GAIN,
  ROUTE_AC_PD,
  ROUTE_P6,
  STATUS_PLANNED,
  STATUS_ROUTE_AC_PD,
} from "./toc-columns"

const FILE = "file:00000000-0000-4000-8000-000000000001"

const drawn = { scene: FILE, image: FILE }

const phase = routes["AC-PR-A"].phases.find(
  ({ workbook }) => workbook === "03B"
)!

const withIds = (rows: JsonObject[], prefix: string) =>
  rows.map((row, index) => ({
    id: `${prefix}${String(index + 1).padStart(2, "0")}`,
    ...row,
  }))

const basisSample: JsonObject = {
  ...sampleBasis,
  stations: withIds(tableOf(sampleBasis, "stations"), "WS-"),
}

const studySample: JsonObject = {
  ...sampleStudy,
  limitations: withIds(tableOf(sampleStudy, "limitations"), "LIM-"),
}

const tocSample: JsonObject = {
  ...sampleTaktAndToc,
  findings: withIds(tableOf(sampleTaktAndToc, "findings"), "TOC-"),
  evidenceCanvas: drawn,
}

const reportSample: JsonObject = {
  ...sampleConstraintReport,
  actions: withIds(tableOf(sampleConstraintReport, "actions"), "ACT-"),
}

const workOf = (
  changes: Partial<{
    basis: JsonObject
    study: JsonObject
    toc: JsonObject
    report: JsonObject
  }> = {}
): GateWork => ({
  limits: startingLimits,
  records: {
    [CAPACITY_BASIS]: changes.basis ?? basisSample,
    [TIME_STUDY]: changes.study ?? studySample,
    [TAKT_AND_TOC]: changes.toc ?? tocSample,
    [CONSTRAINT_REPORT]: changes.report ?? reportSample,
  },
})

const validationProblems = (
  toolId: string,
  payload: JsonObject,
  forSubmit = true
) => {
  const checked = validateRecord(toolId, payload, { forSubmit })

  return checked.ok ? [] : checked.errors
}

const chartsIn = (sections: readonly Section[]) =>
  sections.flatMap((section): ChartDrawing[] =>
    section.kind === "diagram" && section.drawing.kind === "chart"
      ? [section.drawing]
      : []
  )

describe("P2.3 Takt vs Cycle & TOC", () => {
  it("accepts the sample, allows incomplete drafts, and requires its canvas and at least 4 findings", () => {
    expect(validationProblems(TAKT_AND_TOC, tocSample)).toEqual([])

    const noCanvas = Object.fromEntries(
      Object.entries(tocSample).filter(([key]) => key !== "evidenceCanvas")
    )

    expect(validationProblems(TAKT_AND_TOC, noCanvas)).toEqual([
      expect.objectContaining({ field: "evidenceCanvas" }),
    ])
    expect(validationProblems(TAKT_AND_TOC, noCanvas, false)).toEqual([])

    const tooFew = {
      ...tocSample,
      findings: tableOf(tocSample, "findings").slice(0, 3),
    }

    expect(validationProblems(TAKT_AND_TOC, tooFew)).toEqual([
      { field: "findings", message: "Add at least 4 rows." },
    ])
    expect(validationProblems(TAKT_AND_TOC, tooFew, false)).toEqual([])
  })

  it("works out utilization, status, priority, totals and the chart from P2.1 and P2.2", () => {
    const around = workOf()
    const totals = liveValues(TAKT_AND_TOC, tocSample, around)!

    expect(tableOf(totals, "takt")).toEqual([
      {
        station: "Reception, Weighing & Mud Sorting",
        cycle: "16",
        takt: "25",
        utilization: "64%",
        status: "Within takt",
        priority: "4 - Low",
      },
      {
        station: "Rotary Drum Washing & Spray Rinse",
        cycle: "21",
        takt: "25",
        utilization: "84%",
        status: "Within takt",
        priority: "3 - Low",
      },
      {
        station: "Abrasive Peeling & Manual Trimming",
        cycle: "35",
        takt: "25",
        utilization: "140%",
        status: "Bottleneck (over takt)",
        priority: "2 - Secondary",
      },
      {
        station: "Hammer-Mill Grating Unit",
        cycle: "14",
        takt: "25",
        utilization: "56%",
        status: "Within takt",
        priority: "5 - Low",
      },
      {
        station: "Hydraulic Press Dewatering",
        cycle: "48",
        takt: "25",
        utilization: "192%",
        status: "Bottleneck (over takt)",
        priority: "1 - Primary",
      },
    ])
    expect(totals).toMatchObject({
      primaryBottleneck: "WS-05 Hydraulic Press Dewatering",
      findingsVerified: "4 of 4",
      potentialGain: "720 kg/hr",
    })

    const merged = withLive(tocSample, totals)
    const [chart] = chartsIn(sectionsOf(taktAndToc, merged))

    expect(chart).toBeDefined()
    expect(chart!.points).toHaveLength(5)
    expect(chart!.limit).toEqual({
      name: "Takt Time",
      number: 25,
      wrong: "Over Takt Time",
    })
    expect(
      chart!.points
        .filter(({ values }) => values.some((value) => value?.isWrong))
        .map(({ name }) => name)
    ).toEqual(["WS-03", "WS-05"])
  })

  it("draws a cycle just over the takt time as over it, as its status says", () => {
    const even = (cycle: number) =>
      Object.fromEntries([1, 2, 3, 4, 5].map((at) => [`trial${at}`, cycle]))

    // Takt 33.333333. WS-03 has 9 min of setup and downtime, so its cycle is 33.334.
    const around = workOf({
      basis: { ...basisSample, throughput: 900 },
      study: {
        ...studySample,
        trials: tableOf(studySample, "trials").map((row) =>
          row.id === "WS-03" ? { ...row, ...even(24.334) } : row
        ),
      },
    })

    const totals = liveValues(TAKT_AND_TOC, tocSample, around)

    expect(tableOf(totals, "takt")[2]).toMatchObject({
      cycle: "33.334",
      takt: "33.333333",
      status: "Bottleneck (over takt)",
    })
    // Every row has the same takt time, so the chart has one limit.
    expect(tableOf(totals, "takt")[0]).toMatchObject({
      cycle: "16",
      takt: "33.333333",
    })

    const [chart] = chartsIn(
      sectionsOf(taktAndToc, withLive(tocSample, totals))
    )

    expect(chart!.limit).toMatchObject({ number: 33.333333 })
    expect(
      chart!.points
        .filter(({ values }) => values.some((value) => value?.isWrong))
        .map(({ name }) => name)
    ).toEqual(["WS-03", "WS-05"])
  })

  it("reports every P2.3 wrong-answer message on its cell", () => {
    const around = workOf()
    const findings = tableOf(tocSample, "findings")

    const wrong = {
      ...tocSample,
      findings: [
        findings[0]!,
        { ...findings[1]!, classification: "Primary Bottleneck" },
        { ...findings[2]!, verified: "No" },
        { ...findings[3]!, gain: -10 },
      ],
    }

    expect(problemsIn(TAKT_AND_TOC, wrong, around)).toEqual([
      {
        field: "findings",
        row: 1,
        column: "classification",
        message:
          "WS-05 has the longest effective cycle, so WS-03 is not the primary bottleneck.",
      },
      {
        field: "findings",
        row: 2,
        column: "verified",
        message: "Check this on the floor, then pick Yes.",
      },
      {
        field: "findings",
        row: 3,
        column: "gain",
        message: "Enter 0 or more.",
      },
    ])
  })
})

describe("P2.4 Constraint Report", () => {
  it("accepts the sample, requires Custom Machine only for AC-PD, and needs at least 4 actions", () => {
    expect(validationProblems(CONSTRAINT_REPORT, reportSample)).toEqual([])

    const actions = tableOf(reportSample, "actions")

    // Removing machine when routing is AC-PD fails submit.
    const noMachine = {
      ...reportSample,
      actions: actions.with(1, { ...actions[1]!, machine: "" }),
    }

    expect(validationProblems(CONSTRAINT_REPORT, noMachine)).toEqual([
      expect.objectContaining({
        field: "actions",
        row: 1,
        column: "machine",
      }),
    ])

    // Changing routing away from AC-PD does not require Custom Machine.
    const movedToP6 = {
      ...reportSample,
      actions: actions.with(1, {
        ...actions[1]!,
        routing: ROUTE_P6,
        machine: "",
        status: STATUS_PLANNED,
      }),
    }

    expect(validationProblems(CONSTRAINT_REPORT, movedToP6)).toEqual([])

    // Fewer than 4 rows fails submit.
    const tooFew = { ...reportSample, actions: actions.slice(0, 3) }

    expect(validationProblems(CONSTRAINT_REPORT, tooFew)).toEqual([
      { field: "actions", message: "Add at least 4 rows." },
    ])
  })

  it("refuses Status Route AC-PD when Routing Target is not the custom machine", () => {
    const actions = tableOf(reportSample, "actions")

    const mismatched = {
      ...reportSample,
      actions: actions.with(0, {
        ...actions[0]!,
        status: STATUS_ROUTE_AC_PD,
      }),
    }

    expect(problemsIn(CONSTRAINT_REPORT, mismatched, workOf())).toEqual([
      {
        field: "actions",
        row: 0,
        column: "status",
        message:
          "Set Routing Target to the custom machine, or pick another status.",
      },
    ])
  })

  it("works out the five summary rows, action stations and gains, and totals", () => {
    const totals = liveValues(CONSTRAINT_REPORT, reportSample, workOf())!

    expect(tableOf(totals, "summary")).toEqual([
      {
        finding: "Longest cycle allowed for a 500 kg batch at 1,200 kg/hr",
        value: "25 min",
        target: "-",
        status: "Passed",
      },
      {
        finding:
          "Longest effective cycle, WS-05 Hydraulic Press Dewatering, with setup and downtime",
        value: "48 min",
        target: "25 min",
        status: "Passed",
      },
      {
        finding: "Line output now",
        value: "533.3 kg/hr",
        target: "1,200 kg/hr",
        status: "Passed",
      },
      {
        finding: "Lowest OEE of 5 stations, WS-04 Hammer-Mill Grating Unit",
        value: "27.4%",
        target: "65%",
        status: "Passed",
      },
      {
        finding: "Gain expected from 4 findings",
        value: "720 kg/hr",
        target: "666.7 kg/hr",
        status: "Passed",
      },
    ])
    expect(tableOf(totals, "actions")).toEqual([
      { station: "WS-05 Hydraulic Press Dewatering", gain: "420" },
      { station: "WS-03 Abrasive Peeling & Manual Trimming", gain: "240" },
      { station: "WS-04 Hammer-Mill Grating Unit", gain: "0" },
      { station: "WS-02 Rotary Drum Washing & Spray Rinse", gain: "60" },
    ])
    expect(totals).toMatchObject({
      findingsCovered: "4 of 4",
      customMachines: "1",
    })
  })

  it("warns in SUM-05 when gain is below what the line needs, while keeping Gate Status Passed", () => {
    const findings = tableOf(tocSample, "findings")

    const lowerGainToc = {
      ...tocSample,
      findings: findings.with(1, { ...findings[1]!, gain: 100 }),
    }

    const totals = liveValues(
      CONSTRAINT_REPORT,
      reportSample,
      workOf({ toc: lowerGainToc })
    )!

    expect(tableOf(totals, "summary")[4]).toEqual({
      finding: `Gain expected from 4 findings. ${BELOW_NEEDED_GAIN}`,
      value: "580 kg/hr",
      target: "666.7 kg/hr",
      status: "Passed",
    })
  })

  it("ties SUM-04 status to CHK-02 and CHK-03 together", () => {
    const studyWithOneLimitation = {
      ...studySample,
      limitations: tableOf(studySample, "limitations").slice(0, 1),
    }

    const totals = liveValues(
      CONSTRAINT_REPORT,
      reportSample,
      workOf({ study: studyWithOneLimitation })
    )!

    expect(tableOf(totals, "summary")[2]?.status).toBe("Passed")
    expect(tableOf(totals, "summary")[3]?.status).toBe("Failed")
  })
})

describe("CHK-04 and CHK-05", () => {
  it("pass on the sample with the expected found texts", () => {
    expect(bottleneckIsolated.run(workOf())).toEqual({
      found: "WS-05 is the primary bottleneck, 4 of 4 verified",
    })
    expect(actionsRouted.run(workOf())).toEqual({
      found: "4 of 4 findings, 1 custom machine",
    })
  })

  it("fail CHK-04 with each reason and cap lists at five items", () => {
    // Untimed station WS-02.
    const noTrialsWs02 = {
      ...studySample,
      trials: tableOf(studySample, "trials").filter(({ id }) => id !== "WS-02"),
    }

    expect(
      bottleneckIsolated.run(workOf({ study: noTrialsWs02 })).problem
    ).toBe("Not timed: WS-02.")

    // Too few findings + unverified + wrong primary + no primary on rank 1.
    const findings = tableOf(tocSample, "findings")

    const badToc = {
      ...tocSample,
      findings: [
        { ...findings[1]!, classification: "Primary Bottleneck" },
        { ...findings[2]!, verified: "No" },
        findings[3]!,
      ],
    }

    expect(bottleneckIsolated.run(workOf({ toc: badToc })).problem).toBe(
      "Only 3 of 4 findings are complete. Not verified: TOC-03. No finding names WS-05 as the primary bottleneck. Not the primary station: TOC-02."
    )

    // One names it, and only misses its root cause.
    const unfinished = {
      ...tocSample,
      findings: [
        { ...findings[0]!, rootCause: "" },
        ...findings.slice(1),
        { ...findings[3]!, id: "TOC-05" },
      ],
    }

    expect(bottleneckIsolated.run(workOf({ toc: unfinished })).problem).toBe(
      "Not complete: TOC-01."
    )

    // Cap at five items + "and 3 more".
    const eightUnverified = {
      ...tocSample,
      findings: Array.from({ length: 8 }, (_, index) => ({
        ...findings[0]!,
        id: `TOC-0${index + 1}`,
        verified: "No",
      })),
    }

    expect(
      bottleneckIsolated.run(workOf({ toc: eightUnverified })).problem
    ).toBe("Not verified: TOC-01, TOC-02, TOC-03, TOC-04, TOC-05 and 3 more.")
  })

  it("fail CHK-05 when fewer than 4 actions are complete or findings are uncovered, capped at five", () => {
    const actions = tableOf(reportSample, "actions")

    // Removing ACT-03 -> 3 of 4 complete AND No action for TOC-03.
    const withoutAct03 = {
      ...reportSample,
      actions: actions.filter(({ id }) => id !== "ACT-03"),
    }

    expect(actionsRouted.run(workOf({ report: withoutAct03 })).problem).toBe(
      "Only 3 of 4 actions are complete. No action for TOC-03."
    )

    // 8 uncovered findings -> names 5 and "and 3 more".
    const manyFindings = {
      ...tocSample,
      findings: Array.from({ length: 8 }, (_, index) => ({
        ...tableOf(tocSample, "findings")[0]!,
        id: `TOC-0${index + 1}`,
      })),
    }

    const noneCovered = { ...reportSample, actions: [] }

    expect(
      actionsRouted.run(workOf({ toc: manyFindings, report: noneCovered }))
        .problem
    ).toBe(
      "Only 0 of 4 actions are complete. No action for TOC-01, TOC-02, TOC-03, TOC-04, TOC-05 and 3 more."
    )
  })

  it("has all five release rows and three signers on gate PG-2", () => {
    expect(gate.releases.map(({ id, owner }) => [id, owner])).toEqual([
      ["REL-01", "AN"],
      ["REL-02", "AN"],
      ["REL-03", "AN"],
      ["REL-04", "AN"],
      ["REL-05", "PL"],
    ])
    expect(gate.signsFor).toEqual({
      PL: "Constraint report and readiness for P6",
      DE: "Custom machine routing and equipment limits",
      AN: "Time study, OEE and bottleneck numbers",
    })
  })
})

describe("linked-project results of 03B", () => {
  it("carries every part of ACT-02 cleanly through toStore and readCarried", () => {
    const list = results({
      project: "Cassava Line with Timed Stations",
      phase,
      records: workOf().records,
    })

    expect(list).toHaveLength(1)

    const [peeler] = list

    expect(readCarried(toStore(peeler!))).toEqual(peeler)
    expect(peeler).toEqual({
      id: "ACT-02",
      name: "Abrasive Drum Peeler",
      duty: "Redesign abrasive drum clearance & roller geometry to cut manual re-trimming by 70%",
      track: "AC-PD",
      problemStatement:
        'The line "Cassava Line with Timed Stations" needs a custom machine: Abrasive Drum Peeler. Fixed-drum abrasive gap leaves 35% residual peel requiring 6 trimmers.',
      background:
        'Custom machine ACT-02 of "Cassava Line with Timed Stations", from P2 Capacity and bottleneck. WS-03 Abrasive Peeling & Manual Trimming takes 35 min for a batch, and the line allows 25 min.',
      facts: [
        {
          key: "station",
          label: "Station",
          value: "WS-03 Abrasive Peeling & Manual Trimming",
        },
        {
          key: "phenomenon",
          label: "Observed phenomenon",
          value:
            "Manual knife trimming creates 18 min WIP queue after drum peeler",
        },
        {
          key: "rootCause",
          label: "Root cause",
          value:
            "Fixed-drum abrasive gap leaves 35% residual peel requiring 6 trimmers.",
        },
        {
          key: "classification",
          label: "Classification",
          value: "Secondary Constraint",
        },
        { key: "cycle", label: "Effective cycle", value: 35, unit: "min" },
        { key: "takt", label: "Takt time", value: 25, unit: "min" },
        { key: "batch", label: "Batch size", value: 500, unit: "kg" },
        {
          key: "throughput",
          label: "Target throughput",
          value: 1200,
          unit: "kg/hr",
        },
        { key: "gain", label: "Expected gain", value: 240, unit: "kg/hr" },
      ],
      requirements: [
        {
          statement:
            "Meet the design duty: Redesign abrasive drum clearance & roller geometry to cut manual re-trimming by 70%.",
          priority: "F",
        },
        {
          statement:
            "Finish a batch of 500 kg within 25 min, setup and downtime included.",
          priority: "F",
        },
      ],
      targets: [
        {
          property: "Pr1 Function",
          parameter: "Throughput",
          comparison: "At least",
          target: 1200,
          unit: "kg/hr",
          priority: "F",
        },
      ],
    })
  })

  it("ends texts in one full stop even when typed with trailing dots, and returns empty when no custom machine is routed", () => {
    const actions = tableOf(reportSample, "actions")

    // With trailing dots.
    const dotted = results({
      project: "Cassava Line",
      phase,
      records: workOf({
        report: {
          ...reportSample,
          actions: actions.with(1, {
            ...actions[1]!,
            machine: "Abrasive Drum Peeler...",
            intervention: "Redesign abrasive drum clearance..",
            routing: ROUTE_AC_PD,
          }),
        },
      }).records,
    })

    expect(dotted[0]?.problemStatement).toContain(
      "needs a custom machine: Abrasive Drum Peeler."
    )
    expect(dotted[0]?.problemStatement).not.toContain("..")
    expect(dotted[0]?.requirements[0]?.statement).toBe(
      "Meet the design duty: Redesign abrasive drum clearance."
    )

    // Without any custom machine.
    const noCustom = results({
      project: "Cassava Line",
      phase,
      records: workOf({
        report: {
          ...reportSample,
          actions: actions.map((action) => ({
            ...action,
            routing: ROUTE_P6,
            machine: "",
            status: STATUS_PLANNED,
          })),
        },
      }).records,
    })

    expect(noCustom).toEqual([])
  })
})
