import { describe, expect, it } from "vitest"

import { demoPhaseView, demoScreenView } from "@/lib/demo-project"
import { MASTER_SPEC } from "@/lib/tool-id"
import {
  reportChapters,
  reportParts,
  reportSpecifications,
  reportTitleSheet,
  samplePieces,
  statusLines,
} from "@/lib/website-sample"

describe("what the website shows of the sample project", () => {
  it("says where its first three phases stand, from the demo's checks", () => {
    const { checks } = demoPhaseView("02B")
    const failed = checks.filter(({ problem }) => problem !== undefined)

    expect([checks.length, failed.length]).toEqual([7, 1])
    expect(statusLines().map(({ name, text }) => [name, text])).toEqual([
      ["P1 Brief and specifications", "Approved"],
      ["P2 Concepts", "Open, 6 of 7 checks passed"],
      ["P3 Layout and calculations", "Not open yet"],
    ])
  })

  it("leads to each piece it shows, and to the comment on DS-014 as a notification does", async () => {
    const view = await demoScreenView(MASTER_SPEC)
    const thread = view!.threads.find(({ row }) => row?.key === "DS-014")

    expect(
      Object.values(samplePieces).map(({ name, href }) => [name, href])
    ).toEqual([
      ["Specification", "/demo/tools/02A-P1.6"],
      ["Concept scores", "/demo/tools/02B-P4.3"],
      ["Checks", "/demo/phases/02B"],
      ["Comments", `/demo/tools/02A-P1.6#comment-${thread!.id}`],
      ["Approval", "/demo/phases/02A"],
    ])
  })

  it("puts the people of the project on the title sheet", () => {
    expect(reportTitleSheet).toMatchObject({
      title: "Automated Cassava Peeler & Grater Prototype",
      level: "Final-Year Capstone",
      leader: "Kwaku Boateng",
      supervisor: "Dr. K. Mensah-Bonsu",
    })
    expect(reportTitleSheet.students).toEqual([
      { name: "Esi Mansah", does: "Design Lead" },
      { name: "Yaw Frimpong", does: "Analysis & Simulation Engineer" },
      { name: "Abena Darkoa", does: "CAD & Drafting Specialist" },
    ])
  })

  it("has the eight chapters of the thesis", () => {
    expect(reportChapters.map(({ name }) => name)).toEqual([
      "Purpose & Master Design Spec",
      "Concept Synthesis & Selection",
      "Embodiment & Math Models",
      "FEA Simulation & ASME V&V 10",
      "CAD Tree, Master BOM & 2D Pack",
      "Prototype Build & Test Results",
      "Conclusions & Recommendations",
      "Appendix: Drawings, Calcs & Refs",
    ])
  })

  it("has the first eight specifications, each with its target", () => {
    const rows = reportSpecifications()

    expect(rows.map(({ id }) => id)).toEqual(
      Array.from({ length: 8 }, (_, index) => `DS-00${index + 1}`)
    )
    expect(rows[0]).toEqual({
      id: "DS-001",
      parameter: "Continuous cassava peeling & grating throughput",
      target: "At least 150",
      unit: "kg/hr",
      method: "Timed batch weigh test",
    })
    expect(JSON.stringify(rows)).not.toContain("undefined")
  })

  it("has the first eight parts, each costed by its quantity", () => {
    const rows = reportParts()

    expect(rows).toHaveLength(8)
    expect(rows.find(({ name }) => name.includes("Bearing"))).toEqual({
      name: "Pillow Block Bearing Unit (UCP205)",
      quantity: 4,
      madeOrBought: "Bought",
      unitCost: "GHS 85",
      cost: "GHS 340",
    })
  })
})
