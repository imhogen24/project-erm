import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ChartDrawing } from "@imhogen/engine/fields/chart"
import { withLive } from "@imhogen/engine/fields/with-live"
import { sectionsOf, type Section } from "@imhogen/engine/pdf/record-document"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { eq } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import { toolRecords } from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { CAPACITY_BASIS, CHARTS, TIME_STUDY } from "@/lib/tool-id"
import { sampleBasis, sampleStudy } from "@/scripts/db/sample-capacity"
import { sampleCharts } from "@/scripts/db/sample-charts"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent, screenPdf } from "@/server/pdf/screen-pdf"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { createReviewWorld, refused, withCell } from "@/server/phases/testing"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

import { charts } from "./samples"

vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const phase = { workbook: "03B" as const }

const chartsIn = (sections: readonly Section[]) =>
  sections.flatMap((section): ChartDrawing[] =>
    section.kind === "diagram" && section.drawing.kind === "chart"
      ? [section.drawing]
      : []
  )

const wrongIn = ({ points }: ChartDrawing) =>
  points
    .filter(({ values }) => values.some((value) => value?.isWrong))
    .map(({ name }) => name)

// A process project whose second phase is open, with the sheet's numbers saved.
async function openCharts() {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    output: "existing_process",
  })

  await changeRoles({
    ctx: ctx(who.kwaku),
    input: { projectId: id, personId: who.kwaku, roles: ["DE", "AN"] },
  })
  await world.makeReady(id, who.kwaku, who.lecturer)
  await database.transaction(async (transaction) => {
    const by = { transaction, actor: who.lecturer, projectId: id }

    await movePhase(by, {
      workbook: "03A",
      from: "open",
      to: "approved",
      now: NOW,
    })
    await openPhase(by, { workbook: "03B", now: NOW })
  })

  const team = { ...who, id }
  const record = await world.save(team, who.kwaku, CHARTS, sampleCharts)

  // The other screens of the phase, so that it can be approved.
  await world.save(team, who.kwaku, CAPACITY_BASIS, sampleBasis)
  await world.save(team, who.kwaku, TIME_STUDY, sampleStudy)

  return { team, record }
}

describe("the four charts of the sample", () => {
  // The IDs are given as it is saved.
  const values = withLive(sampleCharts, {
    takt: [1, 2, 3, 4, 5].map((each) => ({ id: `WS-0${each}` })),
    scenarios: [1, 2, 3, 4].map((each) => ({ id: `SCN-0${each}` })),
    trials: [1, 2, 3, 4, 5, 6].map((each) => ({ id: `TRL-0${each}` })),
  })

  const drawn = (changed: JsonObject = {}) =>
    chartsIn(sectionsOf(charts, { ...values, ...changed }))

  it("have the axes, the limits and the red points of the sheets", () => {
    expect(
      drawn().map(({ axis, limit }) => [
        axis.bottom,
        axis.top,
        axis.step,
        limit?.number,
      ])
    ).toEqual([
      [0, 50, 10, 25],
      [0, 2500, 500, undefined],
      [0, 1500, 500, 1000],
      [11.4, 12.6, 0.2, 12.5],
    ])
    expect(drawn().map(wrongIn)).toEqual([
      ["WS-03", "WS-05"],
      [],
      ["SCN-01"],
      [],
    ])
  })

  it("follow a lower limit", () => {
    expect(wrongIn(drawn({ highest: 12 })[3]!)).toEqual(["TRL-02", "TRL-04"])
  })
})

describe("saving a screen with a chart", () => {
  it("stores nothing under its key, and refuses what is sent there", async () => {
    const { team, record } = await openCharts()

    const keys = charts.fields
      .filter(({ type }) => type === "diagram")
      .map(({ key }) => key)

    const stored = async () =>
      (
        await database
          .select({ payload: toolRecords.payload })
          .from(toolRecords)
          .where(eq(toolRecords.id, record.id))
      )[0]!.payload

    expect(keys).toHaveLength(4)
    expect(Object.keys(await stored())).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/Chart$/)])
    )

    const before = await stored()

    expect(
      await refused(
        world.save(team, team.kwaku, CHARTS, { [keys[0]!]: "a picture" })
      )
    ).not.toBe("it was not refused")
    expect(await stored()).toEqual(before)

    // Nor does the file of its data hold one.
    const { data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: record.id },
    })

    for (const key of keys) {
      expect(data.payload).not.toHaveProperty(key)
      expect(data.worked_out).not.toHaveProperty(key)
      expect(data.fields.map((field) => field.key)).not.toContain(key)
    }
  })
})

describe("the PDF", () => {
  it("has the four charts under their tables, and the watermark", async () => {
    const { team, record } = await openCharts()

    const pages = await readPdf(
      (
        await screenPdf({
          ctx: ctx(team.lecturer),
          input: { recordId: record.id },
        })
      ).content
    )

    const text = pages.map((page) => page.text).join(" ")

    for (const words of [
      "Takt Time 25",
      "Over Takt Time",
      "Below Needed",
      "Needed 1,000",
      "Highest moisture 12.5",
      "11.4",
      "TRL-06",
    ]) {
      expect(text).toContain(words)
    }

    for (const { pieces } of pages) {
      expect(pieces.some(({ isTurned }) => isTurned)).toBe(true)
    }
  })

  it("of an earlier version draws the numbers kept with it", async () => {
    const { team, record } = await openCharts()

    const drawnIn = async (version?: string) => {
      const { content } = await screenContent({
        ctx: ctx(team.kwaku),
        input: {
          recordId: record.id,
          ...(version !== undefined && { version }),
        },
      })

      return chartsIn(content.sections).map(wrongIn)
    }

    const approve = async (from: number) => {
      for (const { id } of gateOf("03B").releases) {
        await world.tick(team, team.kwaku, id, true, "03B")
      }

      for (const role of ["PL", "DE", "AN"] as const) {
        await world.sign(team, team.kwaku, role, phase)
      }

      await world.submit(team, team.kwaku, at(from), "03B")
      await world.approve(team, team.lecturer, { ...phase, now: at(from + 1) })
    }

    await approve(1)

    const first = await drawnIn()

    await world.ask(team, team.kwaku, {
      ...phase,
      screens: [CHARTS],
      now: at(3),
    })
    await world.reopen(team, team.lecturer, at(4))
    await world.edit(team, team.kwaku, CHARTS, (payload) =>
      withCell(payload, "takt", 2, { cycle: 24 })
    )
    await approve(5)

    expect(first[0]).toEqual(["WS-03", "WS-05"])
    expect((await drawnIn())[0]).toEqual(["WS-05"])
    expect(await drawnIn("1")).toEqual(first)
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("S8 is not there", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { registeredTools } = await import("@/lib/tools")

    expect(registeredTools.map(({ id }) => id)).not.toContain(CHARTS)
  })
})
