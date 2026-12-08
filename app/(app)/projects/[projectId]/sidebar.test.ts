import { describe, expect, it } from "vitest"

import type { ProjectOverview } from "@/server/projects/projects"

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
      { id: "P3a", label: "P3a — Establish the transformation process" },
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
