import type { JsonObject } from "@imhogen/engine/db/schema"
import { waitingId } from "@imhogen/engine/fields/kept-ids"
import {
  brokenIdPicks,
  brokenInheritedLinks,
} from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { withCopiedLists } from "@/lib/copied-lists"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  limitFieldsOf,
  limitOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import { meetsTarget, targetIn } from "@/lib/spec-targets"
import { DOE_PLAN, PRE_TRIAL, SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { INSPECTION, PROOF, proofWork as work, RIG } from "@/samples/proof"
import { without, withoutRow, withRow } from "@/samples/test-data"

import { REGISTER } from "../instrument-picks"
import { preTrial } from "./pre-trial"
import { NAMED_DOMAINS } from "./pre-trial-tables"
import { preTrialProblems, preTrialValues } from "./pre-trial-values"
import { proofAndBoundary } from "./proof-and-boundary"
import { criteria } from "./proof-tables"
import { proofProblems, proofValues } from "./proof-values"
import { rigAndBom } from "./rig-and-bom"
import { rigProblems, rigValues } from "./rig-values"
import { trialClearance } from "./trial-clearance"

type Given = Parameters<typeof work>[0]

const check = (id: string, given: Given = {}) => {
  const { found, problem } = gateOf("04G")
    .checks.find((each) => each.id === id)!
    .run(work(given))

  return [found, problem]
}

const inProof = (table: string, id: string, cells: JsonObject) =>
  withRow(PROOF, table, id, cells)

const inRig = (table: string, id: string, cells: JsonObject) =>
  withRow(RIG, table, id, cells)

const inspected = (id: string, cells: JsonObject) =>
  withRow(INSPECTION, "inspections", id, cells)

const criterion = (id: string, cells: JsonObject) =>
  proofProblems(inProof("criteria", id, cells)).map(({ column, message }) => [
    column,
    message,
  ])

const trials = (given: Given = {}) =>
  preTrialValues(given.inspection ?? INSPECTION, work(given)).trials

const missing = (given: Given) => trialClearance(work(given).records).missing

describe("the gate of 04G", () => {
  it("passes the sheet's sample, and only CHK-08, CHK-10 and CHK-12 may still fail", () => {
    const { checks, releases } = gateOf("04G")

    expect(
      checks.map(({ id, run }) => {
        const { found, problem } = run(work())

        return [id, found, problem]
      })
    ).toEqual([
      ["CHK-01", "5 of 5 boundaries", undefined],
      ["CHK-02", "5 of 5 criteria", undefined],
      ["CHK-03", "5 of 5 subsystems", undefined],
      ["CHK-04", "8 of 8 items", undefined],
      ["CHK-05", "GHS 11,800", undefined],
      ["CHK-06", "6 of 6", undefined],
      ["CHK-07", "6 of 6", undefined],
      ["CHK-08", "6 of 6", undefined],
      ["CHK-09", "0 open", undefined],
      ["CHK-10", "0 open", undefined],
      ["CHK-11", "5 of 5", undefined],
      ["CHK-12", "5 of 5", undefined],
    ])
    expect(
      checks.filter(({ mayStillFail }) => mayStillFail).map(({ id }) => id)
    ).toEqual(["CHK-08", "CHK-10", "CHK-12"])
    expect(releases.map(({ id, owner }) => [id, owner])).toEqual([
      ["REL-01", "DE"],
      ["REL-02", "DE"],
      ["REL-03", "TE"],
      ["REL-04", "TE"],
      ["REL-05", "DE"],
    ])
  })

  it("fails on an empty phase, without a list of rows nobody wrote in", () => {
    expect(
      gateOf("04G").checks.map(
        ({ run }) => run({ limits: startingLimits, records: {} }).problem
      )
    ).toEqual([
      "Only 0 of 5 boundaries are complete.",
      "Only 0 of 5 criteria are complete.",
      "Only 0 of 5 subsystems are complete.",
      "Only 0 of 8 items are complete.",
      "The PoC budget is not set. Ask your supervisor to set it.",
      "Only 0 of 6 inspections are complete.",
      "Only 0 of 5 trials.",
      "Only 0 of 5 trials.",
      undefined,
      undefined,
      "Only 0 of 5 capabilities are complete.",
      "Only 0 of 5 capabilities.",
    ])
  })

  it("reads what exists: every pick and every copy names a field of an earlier screen", () => {
    expect(brokenIdPicks(registeredTools)).toEqual([])
    expect(brokenInheritedLinks(registeredTools)).toEqual([])
  })
})

describe("the scope boundary", () => {
  it("counts what is locked and what crept in", () => {
    expect(proofValues(PROOF)).toEqual({
      boundariesLocked: "5 of 5",
      creepFlags: "0",
      criteriaLocked: "5 of 5",
    })
    expect(
      proofValues(inProof("boundaries", "BND-P03", { creep: "Yes" }))
    ).toMatchObject({ boundariesLocked: "5 of 5", creepFlags: "1" })
    expect(
      proofValues(inProof("boundaries", "BND-P03", { status: "Draft" }))
    ).toMatchObject({ boundariesLocked: "4 of 5" })
  })

  it.each<[JsonObject, string]>([
    [{ creep: "Yes" }, "Not settled yet: BND-P03."],
    [{ status: "Draft" }, "Not settled yet: BND-P03."],
    [
      { excludes: " " },
      "Only 4 of 5 boundaries are complete. Not settled yet: BND-P03.",
    ],
  ])("fails CHK-01 for %j and names the row", (cells, problem) => {
    expect(
      check("CHK-01", { proof: inProof("boundaries", "BND-P03", cells) })
    ).toEqual(["4 of 5 boundaries", problem])
  })

  it("names the three routes as the routes page does", () => {
    const route = tableOf(PROOF, "boundaries").map((row) => row.route)

    expect(route[0]).toBe("Product design, New process line")
  })
})

describe("a demonstration criterion", () => {
  it("picks from the gaps of phase 5 and the hypotheses of phase 6", () => {
    const refs = criteria.field.columns.find(({ key }) => key === "refs")

    expect(refs).toMatchObject({
      multiple: true,
      optionsFrom: [
        { tool: SUBSYSTEMS_AND_TRL, field: "gaps", describedBy: "uncertainty" },
        { tool: DOE_PLAN, field: "hypotheses", describedBy: "statement" },
      ],
    })
  })

  it("is stored as the trials will read it", () => {
    const [air] = tableOf(PROOF, "criteria")

    expect(targetIn(air!)).toMatchObject({
      comparison: "Between",
      target: 135,
      upTo: 145,
    })
    expect(meetsTarget(targetIn(air!), 134.9)).toBe(false)
    expect(meetsTarget(targetIn(air!), 145)).toBe(true)
  })

  it.each<[string, JsonObject, [string, string][]]>([
    ["DEM-01", {}, []],
    // On the limit itself.
    ["DEM-04", { aim: 50 }, []],
    [
      "DEM-04",
      { aim: 50.1 },
      [["aim", "The target does not meet its own limit."]],
    ],
    [
      "DEM-01",
      { aim: 134 },
      [["aim", "The target does not meet its own limit."]],
    ],
    [
      "DEM-01",
      { upTo: 135 },
      [["upTo", "This must be more than the first number."]],
    ],
    [
      "DEM-01",
      { upTo: 130 },
      [["upTo", "This must be more than the first number."]],
    ],
    [
      "DEM-02",
      { comparison: "At least" },
      [["aim", "The target does not meet its own limit."]],
    ],
    // Something is still missing, which the empty cell says.
    ["DEM-01", { upTo: null }, []],
    ["DEM-01", { aim: null }, []],
  ])("%s with %j says %j", (id, cells, expected) => {
    expect(criterion(id, cells)).toEqual(expected)
  })

  it("must be locked, complete and right for CHK-02", () => {
    expect(
      check("CHK-02", {
        proof: inProof("criteria", "DEM-02", { locked: "No" }),
      })
    ).toEqual(["4 of 5 criteria", "Not settled yet: DEM-02."])
    expect(
      check("CHK-02", { proof: inProof("criteria", "DEM-02", { aim: 13 }) })[1]
    ).toBe("Only 4 of 5 criteria are complete. Not settled yet: DEM-02.")
    expect(
      check("CHK-02", { proof: withoutRow(PROOF, "criteria", "DEM-05") })[1]
    ).toBe("Only 4 of 5 criteria are complete.")
  })
})

describe("a subsystem of the rig", () => {
  const WHOLE = "Enter a whole number from 1 to 9."

  it.each<[JsonObject, [string, string][]]>([
    [{ entryTrl: 4, targetTrl: 4 }, []],
    [{ targetTrl: 5 }, [["targetTrl", "A bench-top rig shows at most TRL 4."]]],
    [
      { targetTrl: 2 },
      [["targetTrl", "The target cannot be below the entry TRL."]],
    ],
    [{ targetTrl: 10 }, [["targetTrl", WHOLE]]],
    [
      { entryTrl: 0, targetTrl: 3.5 },
      [
        ["entryTrl", WHOLE],
        ["targetTrl", WHOLE],
      ],
    ],
    [{ entryTrl: null }, []],
  ])("with %j says %j", (cells, expected) => {
    expect(
      rigProblems(inRig("architecture", "ARC-01", cells)).map(
        ({ column, message }) => [column, message]
      )
    ).toEqual(expected)
  })

  it("must be ready, and every criterion shown by one, for CHK-03", () => {
    const rowOf = (id: string, cells: JsonObject) => ({
      rig: inRig("architecture", id, cells),
    })

    expect(check("CHK-03", rowOf("ARC-02", { ready: "No" }))).toEqual([
      "4 of 5 subsystems",
      "Not settled yet: ARC-02.",
    ])
    expect(check("CHK-03", rowOf("ARC-02", { targetTrl: 5 }))[1]).toBe(
      "Only 4 of 5 subsystems are complete. Not settled yet: ARC-02."
    )
    // DEM-05 was only shown by ARC-05, and DEM-04 is still shown by ARC-03.
    expect(check("CHK-03", rowOf("ARC-05", { criteria: "DEM-04" }))[1]).toBe(
      "No subsystem shows: DEM-05."
    )
    expect(check("CHK-03", rowOf("ARC-02", { criteria: "DEM-01" }))[1]).toBe(
      undefined
    )
    // A criterion that was removed is no answer.
    expect(
      check("CHK-03", { proof: withoutRow(PROOF, "criteria", "DEM-05") })[1]
    ).toBe("Only 4 of 5 subsystems are complete. Not settled yet: ARC-05.")
  })
})

describe("the bill of materials", () => {
  const costing = (unitCost: number) => ({
    rig: inRig("parts", "POC-01", { unitCost }),
  })

  it("adds up its lines against the budget", () => {
    const values = rigValues(RIG, work())

    expect(tableOf(values, "parts").map(({ totalCost }) => totalCost)).toEqual([
      "1,850",
      "2,400",
      "1,450",
      "2,200",
      "1,350",
      "1,150",
      "950",
      "450",
    ])
    expect(values).toMatchObject({
      subsystemsReady: "5 of 5",
      itemsProcured: "8 of 8",
      pocCost: "GHS 11,800",
      budgetCap: "GHS 12,500",
      budgetLeft: "GHS 700 left",
    })
    expect(rigValues(RIG, work({ cap: 11_000 })).budgetLeft).toBe(
      "GHS 800 over"
    )
    expect(rigValues(RIG, work({ cap: null }))).toMatchObject({
      budgetCap: "Not set",
      budgetLeft: "Not set",
    })
  })

  it("multiplies by the quantity, and never keeps a total somebody sent", () => {
    const parts = (cells: JsonObject) =>
      tableOf(rigValues(inRig("parts", "POC-01", cells), work()), "parts")[0]

    expect(parts({ quantity: 3 })?.totalCost).toBe("5,550")
    expect(parts({ quantity: null, totalCost: 1 })?.totalCost).toBe("-")
  })

  it("passes CHK-05 on the cap, fails above it by how much, and asks for one that is not set", () => {
    expect(check("CHK-05", costing(1850 + 700))).toEqual([
      "GHS 12,500",
      undefined,
    ])
    expect(check("CHK-05", costing(1850 + 701))).toEqual([
      "GHS 12,501",
      "The rig costs GHS 12,501, GHS 1 over the PoC budget.",
    ])
    expect(check("CHK-05", { cap: null })[1]).toBe(
      "The PoC budget is not set. Ask your supervisor to set it."
    )
  })

  it("takes something borrowed for 0, and no quantity of 0", () => {
    const said = (cells: JsonObject) =>
      rigProblems(inRig("parts", "POC-02", cells)).map(({ column }) => column)

    expect(said({ unitCost: 0 })).toEqual([])
    expect(said({ unitCost: -1 })).toEqual(["unitCost"])
    expect(said({ quantity: 0 })).toEqual(["quantity"])
    expect(
      check("CHK-04", { rig: inRig("parts", "POC-02", { unitCost: 0 }) })[1]
    ).toBeUndefined()
  })

  it("must all be in the workshop for CHK-04", () => {
    expect(
      check("CHK-04", { rig: inRig("parts", "POC-04", { procured: "No" }) })
    ).toEqual(["7 of 8 items", "Not settled yet: POC-04."])
  })
})

describe("the pre-trial inspection", () => {
  const actions = (inspection: JsonObject) =>
    tableOf(
      preTrialValues(inspection, work({ inspection })),
      "inspections"
    ).map(({ gateAction }) => gateAction)

  // INS-03 was calibrated on 1 October 2026, for 180 days.
  const early = inspected("INSP-04", { inspectedOn: "2026-09-30" })

  it("clears the sample for its trials", () => {
    expect(preTrialValues(INSPECTION, work())).toMatchObject({
      inspectionsCleared: "6 of 6",
      trials: "Cleared for trials",
    })
    expect(actions(INSPECTION)).toEqual(Array(6).fill("Cleared"))
  })

  it.each(["Pending", "Fail"])("holds the trials on %s", (result) => {
    const inspection = inspected("INSP-03", { result })

    expect(preTrialValues(inspection, work())).toMatchObject({
      inspectionsCleared: "5 of 6",
      trials: "Hold trial execution. Not cleared: INSP-03.",
    })
    expect(actions(inspection)[2]).toBe("Hold")
    expect(check("CHK-06", { inspection })).toEqual([
      "5 of 6",
      "Not cleared: INSP-03.",
    ])
  })

  it("works out the gate action, whatever was sent for it", () => {
    expect(
      actions(
        inspected("INSP-01", { result: "Fail", gateAction: "Cleared" })
      )[0]
    ).toBe("Hold")
  })

  it("says nothing of a row nobody has written in, which still holds the trials", () => {
    const inspection = {
      ...INSPECTION,
      inspections: [
        ...tableOf(INSPECTION, "inspections"),
        { id: waitingId(), result: "Pending" },
      ],
    }

    expect(actions(inspection).at(-1)).toBe("-")
    expect(trials({ inspection })).toBe(
      "Hold trial execution. Not cleared: the new row."
    )
  })

  it("holds an inspection whose instrument was not calibrated that day, and says which", () => {
    expect(actions(early)[3]).toBe("Hold")
    expect(preTrialProblems(early, work())).toEqual([
      {
        field: "inspections",
        row: 3,
        column: "instruments",
        message: "INS-03 was not calibrated on this day.",
      },
    ])
    expect(check("CHK-06", { inspection: early })[1]).toBe(
      "Not cleared: INSP-04."
    )
    // Its first day counts.
    expect(
      actions(inspected("INSP-04", { inspectedOn: "2026-10-01" }))[3]
    ).toBe("Cleared")
  })

  it("does so too before it was ever saved, with the copy the screen reads", () => {
    const typed = without(early, REGISTER)
    const around = work({ inspection: { [REGISTER]: INSPECTION[REGISTER]! } })

    expect(preTrialProblems(typed, around)).toHaveLength(1)
    expect(preTrialValues(typed, around)).toMatchObject({
      inspectionsCleared: "5 of 6",
      trials: "Hold trial execution. Not cleared: INSP-04.",
    })
  })

  it("asks for the instruments of a sensor calibration, and of no other", () => {
    const said = (id: string) =>
      typedProblems(
        PRE_TRIAL,
        inspected(id, { instruments: "" }),
        withCopiedLists(preTrial, preTrial, INSPECTION),
        work()
      ).map(({ column, message }) => [column, message])

    expect(said("INSP-04")).toEqual([
      ["instruments", "Pick the instruments that were checked."],
    ])
    expect(said("INSP-01")).toEqual([])
    expect(
      check("CHK-06", {
        inspection: inspected("INSP-04", { instruments: "" }),
      })[1]
    ).toBe("Only 5 of 6 inspections are complete. Not cleared: INSP-04.")
  })

  it.each(NAMED_DOMAINS)("needs one inspection for %s", (domain) => {
    const { id } = tableOf(INSPECTION, "inspections").find(
      (row) => row.domain === domain
    )!

    const inspection = withRow(INSPECTION, "inspections", String(id), {
      domain: "Other",
    })

    expect(check("CHK-06", { inspection })).toEqual([
      "6 of 6",
      `No inspection for: ${domain}.`,
    ])
    expect(trials({ inspection })).toBe(
      `Hold trial execution. No inspection for: ${domain}.`
    )
  })
})

describe("the trials", () => {
  it.each<[Given, string]>([
    [
      { proof: inProof("criteria", "DEM-02", { locked: "No" }) },
      "Not locked: DEM-02.",
    ],
    [
      { proof: withoutRow(PROOF, "criteria", "DEM-05") },
      // ARC-05 showed only that one.
      "Only 4 of 5 criteria are complete. Only 4 of 5 subsystems are complete. Not ready: ARC-05.",
    ],
    [
      { rig: inRig("architecture", "ARC-04", { ready: "No" }) },
      "Not ready: ARC-04.",
    ],
    [
      { rig: withoutRow(RIG, "parts", "POC-08") },
      "Only 7 of 8 items are complete.",
    ],
    [
      { rig: inRig("parts", "POC-04", { procured: "No" }) },
      "Not procured: POC-04.",
    ],
    [
      { inspection: withoutRow(INSPECTION, "inspections", "INSP-06") },
      "Only 5 of 6 inspections are complete. No inspection for: Fire Suppression & PPE.",
    ],
  ])("are on hold, and say what is missing", (given, expected) => {
    expect(missing(given)).toBe(expected)
    expect(trials(given)).toBe(`Hold trial execution. ${expected}`)
  })

  it("follow neither the budget nor the boundaries, which have checks of their own", () => {
    expect(
      missing({
        cap: null,
        proof: inProof("boundaries", "BND-P01", { status: "Draft" }),
      })
    ).toBeUndefined()
  })
})

describe("what nobody types", () => {
  it.each([
    [proofAndBoundary, ["boundariesLocked", "creepFlags", "criteriaLocked"]],
    [
      rigAndBom,
      [
        "subsystemsReady",
        "itemsProcured",
        "pocCost",
        "budgetCap",
        "budgetLeft",
        "parts.totalCost",
      ],
    ],
    [
      preTrial,
      [REGISTER, "inspectionsCleared", "trials", "inspections.gateAction"],
    ],
  ])("is filled in by the app", (tool, keys) => {
    const filled = tool.fields.flatMap((field) => [
      ...(field.systemFilled ? [field.key] : []),
      ...(field.type === "table"
        ? field.columns.flatMap((column) =>
            "systemFilled" in column && column.systemFilled
              ? [`${field.key}.${column.key}`]
              : []
          )
        : []),
    ])

    expect(filled).toEqual(expect.arrayContaining(keys))
  })
})

describe("the maximum PoC budget", () => {
  it("is a limit of research alone that the supervisor must set", () => {
    const has = (track: Parameters<typeof limitsOfRoute>[0]) =>
      limitsOfRoute(track).some(({ key }) => key === "max_poc_budget")

    expect(limitOf("max_poc_budget")).toMatchObject({
      name: "Maximum PoC budget",
      unit: "GHS",
      rule: "at_most",
      startsOn: null,
    })
    expect(has("AC-RD")).toBe(true)
    expect((["AC-PD", "AC-PR-A", "AC-PR-B"] as const).some(has)).toBe(false)
    expect(
      limitFieldsOf("max_poc_budget").safeParse({
        value: "0",
        reason: "None",
      }).success
    ).toBe(false)
  })
})
