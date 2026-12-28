import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { files } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  EVIDENCE_AND_PRIOR_ART,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
  TECH_REGISTRY,
  NORMALIZED_MCDA,
  SENSITIVITY_AND_GAPS,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
import { screenDataOf } from "@/server/data/screen-data"
import { readLimits } from "@/server/limits/read-limits"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { refused, type Team } from "./testing"
import { at, createFieldWorld } from "./testing-field"

vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 })

const world = createFieldWorld()

const { database, ctx, approvePhase } = world

let team: Team

const rowsOf = z.array(z.record(z.string(), z.json()))

const started = world.once(async (): Promise<Team> => {
  const made = await world.started()

  await approvePhase(made, "04B", 5)

  const [diagram] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: "prisma-flow--test.png",
      name: "prisma-flow.png",
      size: 1000,
      contentType: "image/png",
      uploadedBy: made.kwaku,
      projectId: made.id,
    })
    .returning({ id: files.id })

  const picture = `file:${diagram!.id}`

  await world.save(made, made.kwaku, SEARCH_STRATEGY, sampleSearch)
  await world.save(made, made.kwaku, SOURCE_SCREENING, sampleScreening)
  await world.save(made, made.kwaku, EVIDENCE_AND_PRIOR_ART, {
    ...sampleEvidence,
    prismaDiagram: { scene: picture, image: picture },
  })
  await world.save(made, made.kwaku, SYNTHESIS_AND_GAPS, sampleSynthesis)

  return made
})

const view = (workbook = "04C" as const) =>
  world.view(team, team.kwaku, workbook)

const checkById = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!

const setCell = (toolId: string, table: string, id: string, cell: JsonObject) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: rowsOf
      .parse(payload[table])
      .map((row) => (row.id === id ? { ...row, ...cell } : row)),
  }))

async function shown(toolId: string, version?: string, actor = team.kwaku) {
  const screen = await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  })

  return screen!
}

async function optionsOf(toolId: string, table: string, key: string) {
  const { tool } = await shown(toolId)
  const field = tool.fields.find((each) => each.key === table)

  const column =
    field?.type === "table"
      ? field.columns.find((each) => each.key === key)
      : undefined

  return column?.type === "select"
    ? column.options.map((option) => option.split(":")[0])
    : []
}

// With the release list on Yes and all three signatures on the work as it is, so only
// an answer or a check can be why.
const isRefused = async () =>
  (await refused(world.submitSigned(team, "04C", 9))) ===
  "This phase cannot be submitted yet."

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

describe("P3.3 and P3.4 while 04C is open", () => {
  it("can be submitted as the sample is, through the steps the refusals take", async () => {
    expect(await isRefused()).toBe(false)
    expect((await view()).state).toBe("in_review")
  })

  it("offers only Included sources on P3.3 and verified evidence on P3.4", async () => {
    expect(await optionsOf(EVIDENCE_AND_PRIOR_ART, "evidence", "source")).toEqual(
      [
        "LIT-01",
        "LIT-02",
        "LIT-03",
        "LIT-04",
        "LIT-05",
        "LIT-06",
        "LIT-07",
        "LIT-08",
      ]
    )
    expect(
      await optionsOf(EVIDENCE_AND_PRIOR_ART, "evidence", "questions")
    ).toEqual(["RQ-01", "RQ-02", "RQ-03", "RQ-04", "RQ-05"])
    expect(await optionsOf(SYNTHESIS_AND_GAPS, "themes", "evidence")).toEqual([
      "EVD-01",
      "EVD-02",
      "EVD-03",
      "EVD-04",
      "EVD-05",
      "EVD-06",
      "EVD-07",
      "EVD-08",
    ])
    expect(await optionsOf(SYNTHESIS_AND_GAPS, "gaps", "downstream")).toEqual([
      "P4",
      "P5",
      "P6",
      "P7",
    ])
  })

  it("flags EVD-05 as wrong when LIT-05 becomes Pending on P3.2, and fails CHK-04 and CHK-06", async () => {
    await setCell(SOURCE_SCREENING, "sources", "LIT-05", { stage: "Pending" })

    const p33 = await shown(EVIDENCE_AND_PRIOR_ART)

    expect(
      typedProblems(EVIDENCE_AND_PRIOR_ART, p33.values, p33.tool, p33.around)
    ).toEqual([
      {
        field: "evidence",
        row: 4,
        column: "source",
        message: "LIT-05 is not one of the options",
      },
    ])
    expect(p33.worked.citationsVerified).toBe("7 of 8")
    expect(await checkById("CHK-04")).toMatchObject({
      problem: "Not settled yet: EVD-05.",
    })
    expect((await shown(SYNTHESIS_AND_GAPS)).worked).toMatchObject({
      themesVerified: "3 of 4",
      uncitedClaims: "1",
    })
    expect(await checkById("CHK-06")).toMatchObject({
      problem: "No verified evidence: SYN-01.",
    })
  })

  it("fails CHK-04 and reports an uncited claim on P3.4 when EVD-02 Cite Verified? is No", async () => {
    await setCell(EVIDENCE_AND_PRIOR_ART, "evidence", "EVD-02", {
      verified: "No",
    })

    expect(await checkById("CHK-04")).toMatchObject({
      found: "7 of 8 evidence rows",
      problem: "Not settled yet: EVD-02.",
    })
    expect((await shown(SYNTHESIS_AND_GAPS)).worked).toMatchObject({
      themesVerified: "3 of 4",
      uncitedClaims: "1",
    })
    expect(await checkById("CHK-06")).toMatchObject({
      found: "3 of 4 themes, 4 of 4 gaps, 1 uncited claim",
      problem: "No verified evidence: SYN-02.",
    })
    expect(await isRefused()).toBe(true)
  })

  it("blocks submission when a prior-art row is marked Blocked (Legal Claim)", async () => {
    await setCell(EVIDENCE_AND_PRIOR_ART, "priorArt", "PAT-02", {
      legalClaim: "Blocked (Legal Claim)",
    })

    expect(await checkById("CHK-05")).toMatchObject({
      found: "3 of 4 prior-art rows, 1 legal claim",
      problem:
        "Legal claim: PAT-02. Compare only how it works, and remove the claim.",
    })
    expect(await isRefused()).toBe(true)
  })

  it("fails CHK-06 when GAP-R02 Routed? is No", async () => {
    await setCell(SYNTHESIS_AND_GAPS, "gaps", "GAP-R02", { routed: "No" })

    expect((await shown(SYNTHESIS_AND_GAPS)).worked.gapsRouted).toBe("3 of 4")
    expect(await checkById("CHK-06")).toMatchObject({
      found: "4 of 4 themes, 3 of 4 gaps, 0 uncited claims",
      problem: "Not settled yet: GAP-R02.",
    })
    expect(await isRefused()).toBe(true)
  })

  it("enforces Minimum evidence rows on CHK-04 and the screen", async () => {
    const { limits } = await readLimits({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id },
    })

    expect(
      limits.find((limit) => limit.key === "min_evidence_rows")
    ).toMatchObject({
      value: 6,
      usedIn: [
        { phase: expect.stringContaining("Literature and earlier inventions") },
      ],
    })

    await world.setLimit(team, "min_evidence_rows", "9")
    expect(await checkById("CHK-04")).toMatchObject({
      problem: "Only 8 of 9 evidence rows are complete.",
    })

    const { tool, values, around } = await shown(EVIDENCE_AND_PRIOR_ART)

    expect(
      typedProblems(EVIDENCE_AND_PRIOR_ART, values, tool, around)
    ).toEqual([{ field: "evidence", message: "Add at least 9 rows." }])
  })

  it("puts worked-out values in the PDF and Export data of P3.3 and P3.4", async () => {
    for (const [toolId, values] of [
      [EVIDENCE_AND_PRIOR_ART, ["8 of 8", "4 of 4"]],
      [SYNTHESIS_AND_GAPS, ["4 of 4", "0"]],
    ] as const) {
      const { recordId } = await shown(toolId)
      const input = { recordId: recordId! }

      const data = JSON.stringify(
        await screenDataOf({ ctx: ctx(team.kwaku), input, now: NOW })
      )

      const { content } = await screenContent({
        ctx: ctx(team.kwaku),
        input,
        now: NOW,
      })

      const printed = JSON.stringify(content.sections)

      for (const value of values) {
        expect(data, `${toolId} data`).toContain(`"${value}"`)
        expect(printed, `${toolId} PDF`).toContain(`"${value}"`)
      }

      expect(printed.includes("not a legal opinion")).toBe(
        toolId === EVIDENCE_AND_PRIOR_ART
      )
    }
  })

  it("is read-only for supervisor and hidden from outsiders", async () => {
    for (const toolId of [EVIDENCE_AND_PRIOR_ART, SYNTHESIS_AND_GAPS]) {
      const seen = await shown(toolId, undefined, team.lecturer)

      expect("screen" in seen && seen.screen.can.write).toBe(false)
      expect(await refused(shown(toolId, undefined, team.yaw))).toBe(
        "Page not found"
      )
    }
  })
})

describe("approving and reopening 04C", () => {
  it("locks 04C and opens 04D on approval, and keeps version 1 funnel and counts after reopening", async () => {
    await approvePhase(team, "04C", 10)

    expect((await view("04C")).state).toBe("approved")
    expect(await world.view(team, team.kwaku, "04D")).toMatchObject({
      state: "open",
      screens: [
        { toolId: CRITERIA_AND_WEIGHTS, state: "notStarted" },
        { toolId: TECH_REGISTRY, state: "notStarted" },
        { toolId: NORMALIZED_MCDA, state: "notStarted" },
        { toolId: SENSITIVITY_AND_GAPS, state: "notStarted" },
      ],
    })

    // Reopen 04C with a change request, change a search and a citation.
    await world.ask(team, team.kwaku, {
      workbook: "04C",
      screens: [SEARCH_STRATEGY, EVIDENCE_AND_PRIOR_ART],
      now: at(20),
    })
    await world.reopen(team, team.lecturer, at(21))

    await setCell(SEARCH_STRATEGY, "searches", "QRY-05", { status: "Planned" })
    await setCell(EVIDENCE_AND_PRIOR_ART, "evidence", "EVD-02", {
      verified: "No",
    })

    // Draft now reflects both changes.
    expect((await shown(SOURCE_SCREENING)).worked.unaccounted).toBe("-10")
    expect((await shown(EVIDENCE_AND_PRIOR_ART)).worked.citationsVerified).toBe(
      "7 of 8"
    )
    expect((await shown(SYNTHESIS_AND_GAPS)).worked).toMatchObject({
      themesVerified: "3 of 4",
      uncitedClaims: "1",
    })

    // Version 1 keeps its original funnel, citation count and synthesis counts.
    expect((await shown(SOURCE_SCREENING, "1")).worked.unaccounted).toBe("0")
    expect(
      (await shown(EVIDENCE_AND_PRIOR_ART, "1")).worked.citationsVerified
    ).toBe("8 of 8")
    expect((await shown(SYNTHESIS_AND_GAPS, "1")).worked).toMatchObject({
      themesVerified: "4 of 4",
      uncitedClaims: "0",
    })
  })
})
