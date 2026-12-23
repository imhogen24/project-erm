import { describe, expect, it } from "vitest"

import type { ProjectOverview } from "@imhogen/engine/projects/projects"

import { projectNav } from "./sidebar"

function tool(toolId: string, workbook = "wb05") {
  return {
    toolId,
    name: toolId,
    workbook,
    state: "locked" as const,
    waitingOn: null,
    note: null,
  }
}

function overview(tools: ProjectOverview["tools"]) {
  return {
    id: "project",
    name: "Meat Slicer",
    requestId: "R-1",
    serviceTrack: "Tier_1" as const,
    tools,
  }
}

function wb05(tools: ProjectOverview["tools"]) {
  return projectNav(overview(tools)).workbooks.find(
    (workbook) => workbook.id === "wb05"
  )!
}

describe("the side tree's folders", () => {
  it("puts P3a.1 and P3a.2 in the P3a folder and leaves P1 and P2 loose", () => {
    const workbook = wb05([
      tool("P1.6"),
      tool("P2.1"),
      tool("P2.2"),
      tool("P3a.1"),
      tool("P3a.2"),
    ])

    expect(workbook.folders).toEqual([
      { id: "P3a", label: "Establish the transformation process" },
    ])
    expect(workbook.tools.map((each) => [each.toolId, each.folder])).toEqual([
      ["P1.6", undefined],
      ["P2.1", undefined],
      ["P2.2", undefined],
      ["P3a.1", "P3a"],
      ["P3a.2", "P3a"],
    ])
  })

  it("shows no folder while none of its tools exists", () => {
    expect(wb05([tool("P1.1")]).folders).toBeUndefined()
    expect(
      projectNav(overview([tool("D1.1", "wb01")])).workbooks[0]!.folders
    ).toBeUndefined()
  })
})

describe("the side tree's names", () => {
  it("names each workbook without its code", () => {
    const labels = projectNav(overview([])).workbooks.map((each) => each.label)

    expect(labels.slice(0, 5)).toEqual([
      "Onboarding",
      "Contracting",
      "Payments",
      "Team planning",
      "Engineering design",
    ])
  })
})

describe("tools the person may not open", () => {
  it("are listed in route order among the others, with no access and no state", () => {
    const nav = projectNav({
      ...overview([tool("P1.1"), tool("P1.3")]),
      noAccess: [
        { toolId: "P1.2", name: "Life Phase Analysis", workbook: "wb05" },
      ],
    })

    const tools = nav.workbooks.find((each) => each.id === "wb05")!.tools

    expect(tools.map((each) => [each.toolId, each.access])).toEqual([
      ["P1.1", true],
      ["P1.2", false],
      ["P1.3", true],
    ])
    expect(tools[1]).toMatchObject({ open: false, state: "notStarted" })
  })

  it("fill a workbook the person may open nothing in", () => {
    const nav = projectNav({
      ...overview([]),
      noAccess: [
        { toolId: "D3.1", name: "Payment Terms Extract", workbook: "wb03" },
      ],
    })

    expect(
      nav.workbooks.find((each) => each.id === "wb03")!.tools
    ).toHaveLength(1)
  })
})
