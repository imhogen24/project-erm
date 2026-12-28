import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { answersNow, changedFields } from "./changed-fields"
import {
  DEFINITIVE_SPEC,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  MASTER_BOM,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"

import {
  createReviewWorld,
  partsWith,
  partsWithQuantity,
  BRIEF,
  MASTER_BOM_SAMPLE,
  type Team,
} from "./testing"

// A screen of a phase no test here opens, with a value from BRIEF and one the app fills
// in as the record is submitted.
registerTool(
  defineTool({
    id: "X1",
    name: "Layout",
    workbook: "02C",
    tier: "both",
    fields: [
      { key: "note", label: "Note", type: "text" },
      {
        key: "objective",
        label: "Objective",
        type: "longText",
        inherited: { tool: DESIGN_BRIEF, field: "primaryObjective" },
      },
      { key: "token", label: "Token", type: "text", systemFilled: true },
    ],
  })
)

const world = createReviewWorld()

const changed = (toolId: string, before: JsonObject, after: JsonObject) =>
  changedFields(new Map([[toolId, before]]), new Map([[toolId, after]])).get(
    toolId
  )

describe("what changed since a version", () => {
  it.each<[string, string, JsonObject, JsonObject, string[]]>([
    [
      "another text",
      DESIGN_BRIEF,
      BRIEF,
      { ...BRIEF, primaryObjective: "Deliver >=180 kg/hr." },
      ["Primary Objective"],
    ],
    [
      "a quantity in a table",
      MASTER_BOM,
      MASTER_BOM_SAMPLE,
      { ...MASTER_BOM_SAMPLE, ...partsWithQuantity("Pillow Block", 3) },
      ["Parts"],
    ],
    [
      "a row more",
      MASTER_BOM,
      MASTER_BOM_SAMPLE,
      { ...MASTER_BOM_SAMPLE, ...partsWith(10) },
      ["Parts"],
    ],
    ["the same values", DESIGN_BRIEF, BRIEF, structuredClone(BRIEF), []],
    [
      "the same table",
      MASTER_BOM,
      MASTER_BOM_SAMPLE,
      { ...MASTER_BOM_SAMPLE, ...partsWithQuantity("Pillow Block", 4) },
      [],
    ],
    [
      "two fields, in the order of the screen",
      DESIGN_BRIEF,
      BRIEF,
      { ...BRIEF, primaryObjective: "Other", problemStatement: "Other" },
      ["Problem Statement", "Primary Objective"],
    ],
    [
      "an answer taken away",
      MASTER_BOM,
      MASTER_BOM_SAMPLE,
      { ...MASTER_BOM_SAMPLE, changes: [] },
      ["Simulation changes in the parts list"],
    ],
    [
      "an empty answer, however it is stored",
      DESIGN_BRIEF,
      { problemStatement: "A" },
      { problemStatement: "A", primaryObjective: "", stakeholders: [{}] },
      [],
    ],
    [
      "a number stored as text, and a total worked out again",
      DEFINITIVE_SPEC,
      { parts: [{ name: "Frame", quantity: 4, lineTotal: 340 }] },
      { parts: [{ name: "Frame", quantity: "4" }] },
      [],
    ],
    [
      "rows in another order",
      MASTER_BOM,
      { parts: [{ name: "Frame" }, { name: "Belt" }] },
      { parts: [{ name: "Belt" }, { name: "Frame" }] },
      ["Parts"],
    ],
    [
      "a value filled in on submit",
      "X1",
      { note: "A", token: "T" },
      { note: "A" },
      [],
    ],
    [
      "that value between two versions",
      "X1",
      { note: "A", token: "T" },
      { note: "A", token: "U" },
      ["Token"],
    ],
    [
      "cells the screen fixes, stored or not",
      PLAN_AND_STRATEGY,
      { steps: [{ output: "A" }] },
      { steps: [{ step: "P2.1", output: "A" }] },
      [],
    ],
    [
      "an answer that moved to another fixed row",
      LIFE_PHASE_ANALYSIS,
      { activities: [{ activity: "A" }, {}] },
      { activities: [{}, { activity: "A" }] },
      ["All 10 lifecycle phases"],
    ],
  ])("%s", (_what, toolId, before, after, labels) => {
    expect(changed(toolId, before, after)).toEqual(labels)
  })

  it("names every answer of a screen that only one of the two has", () => {
    const only = new Map([["X1", { note: "A" }]])

    expect(changedFields(new Map(), only).get("X1")).toEqual(["Note"])
    expect(changedFields(only, new Map()).get("X1")).toEqual(["Note"])
  })
})

describe("a value copied from another screen", () => {
  let team: Team

  beforeEach(async () => {
    team = await world.setUp()
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)
  })

  afterAll(async () => {
    await world.database.pool.end()
  })

  const record = (state: ToolRecord["state"]): ToolRecord => ({
    id: "00000000-0000-4000-8000-000000000009",
    projectId: team.id,
    toolId: "X1",
    cycle: 1,
    state,
    payload: { note: "A", objective: "Old" },
    updatedAt: new Date(),
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    lockedAt: null,
  })

  it("counts as it is there now for a draft, and as it was copied once submitted", async () => {
    const kept = new Map([
      ["X1", { note: "A", objective: BRIEF.primaryObjective! }],
    ])

    const since = async (state: ToolRecord["state"]) =>
      changedFields(
        kept,
        await answersNow(world.database, [record(state)])
      ).get("X1")

    expect(await since("draft")).toEqual([])
    expect(await since("submitted")).toEqual(["Objective"])

    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      primaryObjective: "Deliver >=180 kg/hr.",
    })
    expect(await since("draft")).toEqual(["Objective"])
  })
})
