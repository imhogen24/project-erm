import { readFile } from "node:fs/promises"

import { readPdf } from "@imhogen/engine/testing/read-pdf"

import { sampleCharts } from "@/scripts/db/sample-charts"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { lockProject } from "@/server/projects/with-project"

import { recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const TAKT = "Takt time against cycle time"

// The sample screen of charts, open and filled in.
async function makeCharts(values = sampleCharts) {
  const made = await makeProcessProject()
  const projectId = made.project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: made.supervisor.id, projectId }
      const now = new Date()

      await movePhase(by, {
        workbook: "03A",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "03B", now })
    })
    await saveScreen({
      ctx: { database, actor: made.leader.id },
      input: { projectId, toolId: "S8", values },
    })
  })

  return { ...made, path: `${made.project.path}/tools/S8` }
}

const figure = (page: Page, name: string) =>
  page.getByRole("figure", { name, exact: true })

const legend = (page: Page, name: string) =>
  figure(page, name).locator('[data-slot="chart-legend"]')

// What a screen reader hears of one point.
const point = (page: Page, chart: string, name: string) =>
  figure(page, chart)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name, exact: true }) })
    .getByRole("cell")

const cycle = (page: Page, row: number) =>
  page.getByLabel(`Eff. Cycle (min), row ${row}`, { exact: true })

test("the charts follow what is typed, before it is saved", async ({
  page,
}) => {
  const { leader, path } = await makeCharts()

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(page.getByRole("figure")).toHaveCount(4)
  await expect(legend(page, TAKT)).toContainText("Takt Time 25")
  await expect(legend(page, TAKT)).toContainText("Over Takt Time")
  await expect(point(page, TAKT, "WS-03")).toHaveText(["35", "25", "Yes"])

  for (const [typed, over] of [
    ["24", "No"],
    ["25", "No"],
    ["25.1", "Yes"],
  ] as const) {
    await cycle(page, 3).fill(typed)
    await expect(point(page, TAKT, "WS-03")).toHaveText([typed, "25", over])
  }

  await cycle(page, 2).fill("")
  await expect(point(page, TAKT, "WS-02")).toHaveText(["-", "25", "-"])

  for (const row of [1, 3, 4, 5]) {
    await cycle(page, row).fill("")
  }

  await expect(figure(page, TAKT)).toHaveText("No numbers to draw yet")
  await cycle(page, 1).fill("30")
  await expect(point(page, TAKT, "WS-01")).toHaveText(["30", "25", "Yes"])

  const moisture = "Exit moisture of each trial"

  await expect(legend(page, moisture)).not.toContainText("Over")
  await page.getByLabel("Highest moisture (%)", { exact: true }).fill("12")
  await expect(legend(page, moisture)).toContainText("Highest moisture 12")
  await expect(legend(page, moisture)).toContainText("Over Highest moisture")
  await expect(point(page, moisture, "TRL-02")).toHaveText([
    "12.1",
    "12",
    "Yes",
  ])
  await expect(point(page, moisture, "TRL-04")).toHaveText([
    "12.2",
    "12",
    "Yes",
  ])
  await expect(point(page, moisture, "TRL-05")).toHaveText(["11.9", "12", "No"])

  const scenarios = "Throughput of each scenario"

  await page.getByRole("button", { name: "Add row" }).nth(2).click()
  await page
    .getByLabel("Throughput (kg/hr), row 5", { exact: true })
    .fill("900")
  await expect(point(page, scenarios, "SCN-05")).toHaveText([
    "900",
    "1,000",
    "Yes",
  ])
})

test("with 30 rows only the box of the chart scrolls on a phone, also with the keyboard", async ({
  page,
}) => {
  const { project, supervisor, path } = await makeCharts({
    ...sampleCharts,
    takt: Array.from({ length: 30 }, (_, index) => ({
      station: `Station ${index + 1}`,
      cycle: index + 5,
      takt: 25,
    })),
  })

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, supervisor.email)
  await page.goto(path)

  // The supervisor reads it, and nothing in it can be changed.
  await expect(page.getByRole("figure")).toHaveCount(4)
  await expect(page.getByRole("figure").locator("input, button")).toHaveCount(0)

  const box = figure(page, TAKT).getByRole("region")

  await expect(box).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
  await box.focus()
  await page.keyboard.press("ArrowRight")
  await expect
    .poll(() => box.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0)
  expect(await sidewaysScroll(page)).toBe(0)

  // Drawing writes nothing.
  expect(
    Object.keys((await recordOf(project.id, "S8"))!.payload).filter((key) =>
      key.endsWith("Chart")
    )
  ).toEqual([])
})

test("Export PDF has the same charts", async ({ page }) => {
  const { leader, path } = await makeCharts()

  await signIn(page, leader.email)
  await page.goto(path)

  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export PDF", exact: true }).click(),
  ])

  const pages = await readPdf(await readFile(await file.path()))
  const text = pages.map((each) => each.text).join(" ")

  for (const words of ["Takt Time 25", "Over Takt Time", "Below Needed"]) {
    await expect(page.locator("figure").getByText(words).first()).toBeVisible()
    expect(text).toContain(words)
  }
})
