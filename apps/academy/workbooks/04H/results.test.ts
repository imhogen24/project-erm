import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import { readCarried, toStore } from "@/lib/carried-result"
import { namesDesign } from "@/lib/design-handoffs"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"
import { hasLinkedPage, resultsIn } from "@/lib/results"
import { RESEARCH_VAULT } from "@/lib/tool-id"
import { sampleResearchVault } from "@/scripts/db/research-closing-answers"

import { results } from "./results"
import { LATER_WORK, NEW_LINE, PRODUCT } from "./vault-tables"

const sample = withGivenIds(RESEARCH_VAULT, undefined, sampleResearchVault)

const resultsOf = (vault: JsonObject | undefined) =>
  results({
    project: "Flash Dryer Research",
    phase: routes["AC-RD"].phases.at(-1)!,
    records: { [RESEARCH_VAULT]: vault },
  })

const [auger, line] = resultsOf(sample)

const withTargets = (...designTargets: JsonObject[]) =>
  resultsOf({
    ...sample,
    designTargets: designTargets.map((row, index) => ({
      id: `HTG-0${index + 1}`,
      for: "HND-01",
      property: "Pr1 Function",
      priority: "S",
      ...row,
    })),
  })[0]!

describe("the results of research", () => {
  it("are its handoffs that become a design, in the order of P8.3", () => {
    expect(
      resultsOf(sample).map(({ id, name, track }) => [id, name, track])
    ).toEqual([
      ["HND-01", "Sanitary Auger and Heat Exchanger", "AC-PD"],
      ["HND-02", "Flash-Drying Line for 1,000 kg/hr", "AC-PR-B"],
    ])
  })

  it("are none without answers, or with only later work", () => {
    expect(resultsOf(undefined)).toEqual([])
    expect(
      resultsOf({
        ...sample,
        handoffs: tableOf(sample, "handoffs").map((row) => ({
          ...row,
          becomes: LATER_WORK,
        })),
      })
    ).toEqual([])
  })

  it("carry what must be designed, what was shown and what is still to solve", () => {
    expect(auger).toEqual({
      id: "HND-01",
      name: "Sanitary Auger and Heat Exchanger",
      duty: "Food-grade SS316L auger and heat exchanger for 1,000 kg/hr",
      track: "AC-PD",
      problemStatement:
        "Food-grade SS316L auger and heat exchanger for 1,000 kg/hr. Still to solve: Sanitary industrial auger that does not bridge at full size.",
      background:
        'The rig dried mash to 11.5 to 12.2% moisture at 35 kg/hr. From the research "Flash Dryer Research".',
      requirements: [
        {
          statement:
            "Sanitary industrial auger that does not bridge at full size",
          priority: "F",
        },
      ],
      targets: [
        {
          property: "Pr1 Function",
          parameter: "Throughput",
          priority: "F",
          comparison: "At least",
          target: 1000,
          unit: "kg/hr",
        },
        {
          property: "Pr5 Safety/Reg",
          parameter: "Factor of safety",
          priority: "F",
          comparison: "At least",
          target: 2,
          unit: "ratio",
        },
      ],
      facts: [
        {
          key: "HTG-01",
          label: "Throughput",
          value: "At least 1000",
          unit: "kg/hr",
        },
        {
          key: "HTG-02",
          label: "Factor of safety",
          value: "At least 2",
          unit: "ratio",
        },
        { key: "builds-on", label: "Builds on", value: "GAP-F02, EVL-04" },
      ],
    })
  })

  it("carry a fact for each value of a line, one of the six by its own ID", () => {
    expect(line!.targets).toEqual([])
    expect(line!.facts).toEqual([
      { key: "PDB-01", label: "Raw Feed Rate", value: 1000, unit: "kg/hr" },
      {
        key: "PDB-02",
        label: "Raw Feed Moisture Content",
        value: 42,
        unit: "% WB",
      },
      {
        key: "PDB-03",
        label: "Target Product Moisture",
        value: 12,
        unit: "% WB",
      },
      {
        key: "HBS-04",
        label: "Drying Air Temperature",
        value: 140,
        unit: "°C",
      },
      {
        key: "HBS-05",
        label: "Specific Energy Consumption",
        value: 3.85,
        unit: "MJ/kg",
      },
      {
        key: "builds-on",
        label: "Builds on",
        value: "EVL-01, EVL-02, EXP-01",
      },
    ])
  })

  it("carry only the cells that the comparison of a target uses", () => {
    const { targets, facts } = withTargets(
      {
        parameter: "Speed",
        comparison: "Between",
        target: 40,
        upTo: 60,
        unit: "rpm",
      },
      {
        parameter: "Finish",
        comparison: "Is",
        targetText: "Food grade",
        target: null,
        unit: "-",
      },
      { parameter: "Length", comparison: "Exactly", target: 900, unit: "mm" }
    )

    expect(targets).toEqual([
      {
        property: "Pr1 Function",
        parameter: "Speed",
        priority: "S",
        comparison: "Between",
        target: 40,
        upTo: 60,
        unit: "rpm",
      },
      {
        property: "Pr1 Function",
        parameter: "Finish",
        priority: "S",
        comparison: "Is",
        targetText: "Food grade",
        unit: "-",
      },
      {
        property: "Pr1 Function",
        parameter: "Length",
        priority: "S",
        comparison: "Exactly",
        target: 900,
        unit: "mm",
      },
    ])
    expect(facts.slice(0, 3).map(({ value }) => value)).toEqual([
      "Between 40 and 60",
      "Food grade",
      900,
    ])
  })

  it("give each handoff only its own rows, and none without picks to build on", () => {
    const [first, second] = resultsOf({
      ...sample,
      handoffs: tableOf(sample, "handoffs")
        .slice(0, 2)
        .map((row) => ({ ...row, becomes: PRODUCT, buildsOn: "" })),
    })

    expect(first!.targets).toHaveLength(2)
    expect(first!.facts.map(({ key }) => key)).toEqual(["HTG-01", "HTG-02"])
    // It has no target, and the rows of a line are not for a product.
    expect(second!.targets).toEqual([])
    expect(second!.facts).toEqual([])
  })

  it("can be saved and read again, and end each text once", () => {
    for (const result of resultsOf(sample)) {
      expect(readCarried(toStore(result))).toEqual(result)
    }

    const [ended] = resultsOf({
      ...sample,
      handoffs: tableOf(sample, "handoffs").map((row) => ({
        ...row,
        scope: "An auger. ",
        open: "Does it bridge?",
      })),
    })

    expect(ended!.problemStatement).toBe(
      "An auger. Still to solve: Does it bridge?"
    )
  })

  it("are registered, so research has the page Linked projects", () => {
    expect(resultsIn("04H")).toBe(results)
    expect(hasLinkedPage("AC-RD")).toBe(true)
  })
})

describe("whether P8.3 names a design", () => {
  it.each([
    [[PRODUCT], true],
    [[LATER_WORK, NEW_LINE], true],
    [[LATER_WORK], false],
    [[""], false],
    [[], false],
  ])("%j is %s", (becomes, isNamed) => {
    expect(
      namesDesign({ handoffs: becomes.map((each) => ({ becomes: each })) })
    ).toBe(isNamed)
  })

  it("is not so without a saved P8.3", () => {
    expect(namesDesign(undefined)).toBe(false)
  })
})
