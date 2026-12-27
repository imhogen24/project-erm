import type { JsonObject } from "@/db/schema"
import { sampleBasis, sampleStudy } from "@/scripts/db/sample-capacity"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { lockProject } from "@/server/projects/with-project"

import { recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const BASIS = "03B-P2.1"

const STUDY = "03B-P2.2"

// The second phase of a process project, open, with these screens saved.
async function makeLine(
  screens: [string, JsonObject][] = [
    [BASIS, sampleBasis],
    [STUDY, sampleStudy],
  ]
) {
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

    for (const [toolId, values] of screens) {
      await saveScreen({
        ctx: { database, actor: made.leader.id },
        input: { projectId, toolId, values },
      })
    }
  })

  const { path } = made.project

  return {
    ...made,
    projectId,
    basis: `${path}/tools/${BASIS}`,
    study: `${path}/tools/${STUDY}`,
    phase: `${path}/phases/03B`,
    limits: `${path}/limits`,
  }
}

const field = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const rowOf = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: id })

const STATIONS = "Workstation cycle breakdown"

const TRIALS = "Stopwatch cycle-time study"

const OEE = "Downtime-inclusive OEE"

const keeps = (projectId: string, toolId: string, text: string) =>
  expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, toolId))?.payload)
    )
    .toContain(text)

test("the takt and the stations follow the typing, and hold after a reload", async ({
  page,
}) => {
  const { leader, basis, projectId, phase } = await makeLine()

  await signIn(page, leader.email)
  await page.goto(basis)
  await expect(field(page, "System Takt Time (min/batch)")).toHaveText("25")
  await expect(field(page, "Longest effective cycle")).toHaveText(
    "48 min, WS-05"
  )

  await field(page, "Target Line Throughput (kg/hr) *").fill("900")
  await expect(field(page, "System Takt Time (min/batch)")).toHaveText("33.33")
  await expect(
    page.getByRole("table", { name: STATIONS }).locator("[data-warns]")
  ).toHaveCount(2)
  await expect(rowOf(page, STATIONS, "WS-03")).toHaveAttribute("data-warns")
  await expect(rowOf(page, STATIONS, "WS-05")).toHaveAttribute("data-warns")

  // A mistake says so at its cell, and its message goes with it.
  const breaks = field(page, "Scheduled Breaks & Sanitation (min/shift) *")
  const wrong = page.getByText("Enter 0 or more, and less than the shift.")

  await breaks.fill("480")
  await expect(wrong).toBeVisible()
  await expect(breaks).toHaveAttribute("aria-invalid", "true")
  await expect(field(page, "System Takt Time (min/batch)")).toHaveText("-")
  await breaks.fill("30")
  await expect(wrong).toHaveCount(0)

  await field(page, "Setup / Chg (min/batch), row 4").fill("0")
  await field(page, "Unplanned DT (min/batch), row 4").fill("0")
  await expect(
    page.getByText("Enter the setup time or the downtime.")
  ).toBeVisible()
  await expect(rowOf(page, STATIONS, "WS-04")).toHaveAttribute("data-warns")
  await keeps(projectId, BASIS, '"throughput":900')
  await expect
    .poll(async () => {
      const stations = (await recordOf(projectId, BASIS))?.payload.stations

      return JSON.stringify(Array.isArray(stations) && stations[3])
    })
    .toContain('"downtime":0')

  await page.reload()
  await expect(field(page, "System Takt Time (min/batch)")).toHaveText("33.33")
  await page.goto(phase)
  await expect(rowOf(page, "Checks", "CHK-01")).toContainText(
    "Downtime missing: WS-04."
  )
})

test("a trial changes the run time of the other screen, and too long an ideal cycle fails the check", async ({
  page,
}) => {
  const { leader, basis, study, projectId, phase } = await makeLine()

  await signIn(page, leader.email)
  await page.goto(study)
  await field(page, "Trial 3 (min/batch), row 5").fill("41")
  await expect(rowOf(page, TRIALS, "WS-05")).toContainText("35")
  await field(page, "Ideal Cyc (min), row 5").fill("42")
  await expect(
    page.getByText(
      "Performance is 103.4%, above 100%. Check the ideal cycle and the batches."
    )
  ).toBeVisible()
  await keeps(projectId, STUDY, '"trial3":41')
  await keeps(projectId, STUDY, '"ideal":42')

  await page.goto(basis)
  await expect(field(page, "Observed Run (min/batch), row 5")).toHaveText("35")
  await expect(field(page, "Effective Cycle (min/batch), row 5")).toHaveText(
    "49"
  )
  await page.goto(phase)
  await expect(rowOf(page, "Checks", "CHK-02")).toContainText(
    "Performance above 100%: WS-05."
  )
})

test("stations that are added, renamed and removed take their rows along", async ({
  page,
}) => {
  const { leader, basis, study, projectId } = await makeLine()

  await signIn(page, leader.email)
  await page.goto(basis)
  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await field(page, "Workstation / Process Stage, row 6").fill("Flash Drying")
  await field(page, "Workstation / Process Stage, row 2").fill("Washing")
  await keeps(projectId, BASIS, '"Flash Drying"')
  await keeps(projectId, BASIS, '"Washing"')

  await page.goto(study)

  for (const table of [TRIALS, OEE]) {
    await expect(rowOf(page, table, "WS-06")).toContainText("Flash Drying")
  }

  await expect(field(page, "Trial 1 (min/batch), row 6")).toHaveValue("")
  await expect(rowOf(page, TRIALS, "WS-02")).toContainText("Washing")
  await expect(field(page, "Trial 1 (min/batch), row 2")).toHaveValue("13.5")
  await expect(
    page.getByRole("table", { name: TRIALS }).getByRole("button", {
      name: /^Remove/,
    })
  ).toHaveCount(0)

  await page.goto(basis)
  await page.getByRole("button", { name: "Remove WS-02" }).press("Enter")
  await page.getByRole("button", { name: "Remove", exact: true }).press("Enter")
  await expect(page.getByRole("button", { name: "Remove WS-03" })).toBeFocused()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(projectId, BASIS))?.payload)
    )
    .not.toContain("Washing")

  await page.goto(study)
  await expect(rowOf(page, TRIALS, "WS-03")).toBeVisible()
  await expect(rowOf(page, TRIALS, "WS-02")).toHaveCount(0)
  await expect(field(page, "Trial 1 (min/batch), row 2")).toHaveValue("24")
  await expect(page.getByText("WS-02 is not one of the options")).toBeVisible()
})

test("an empty phase opens without a mistake, and its trials are typed once the stations are named", async ({
  page,
}) => {
  const { leader, basis, study, projectId } = await makeLine([])

  await signIn(page, leader.email)
  await page.goto(basis)
  await expect(field(page, "System Takt Time (min/batch)")).toHaveText("-")
  await expect(page.locator("[aria-invalid=true]")).toHaveCount(0)
  await field(page, "Workstation / Process Stage, row 1").fill("Weighing")
  await keeps(projectId, BASIS, '"Weighing"')

  await page.goto(study)
  await expect(rowOf(page, TRIALS, "WS-01")).toContainText("Weighing")

  for (const [index, trial] of [10, 10, 10, 9.25, 10.75].entries()) {
    await field(page, `Trial ${index + 1} (min/batch), row 1`).fill(
      String(trial)
    )
  }

  await expect(rowOf(page, TRIALS, "WS-01")).toContainText("15.0%")
  await expect(rowOf(page, TRIALS, "WS-01")).toContainText("Normal")
  await keeps(projectId, STUDY, '"trial5":10.75')
  await page.reload()
  await expect(field(page, "Trial 5 (min/batch), row 1")).toHaveValue("10.75")
})

test("the supervisor only reads, and sets the target", async ({ page }) => {
  const { supervisor, basis, study, limits } = await makeLine()

  await signIn(page, supervisor.email)

  for (const [path, table] of [
    [basis, STATIONS],
    [study, TRIALS],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole("table", { name: table })).toBeVisible()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.getByRole("table").locator("input:enabled, textarea:enabled")
    ).toHaveCount(0)
  }

  await expect(field(page, "Against target")).toHaveText("Below target")
  await page.goto(limits)
  await expect(
    page.getByRole("row").filter({ hasText: "Minimum workstations" })
  ).toContainText("P2 Capacity and bottleneck")

  const target = page.getByRole("row").filter({ hasText: "Target OEE" })

  await expect(target).toContainText("P2 Capacity and bottleneck")
  await target.getByRole("button", { name: /Change/ }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel(/^Value/).fill("101")
  await dialog.getByLabel(/^Why/).fill("Agreed with the plant.")
  await dialog.getByRole("button", { name: /^(Save|Change)/ }).click()
  await expect(dialog).toContainText("Enter a number from 1 to 100.")
  await dialog.getByLabel(/^Value/).fill("25")
  await dialog.getByRole("button", { name: /^(Save|Change)/ }).click()
  await expect(dialog).toHaveCount(0)
  await page.goto(study)
  await expect(field(page, "Against target")).toHaveText("On target")
})

test("nothing scrolls sideways on a phone", async ({ page }) => {
  const { leader, basis, study, phase } = await makeLine()

  await page.setViewportSize({ width: 375, height: 800 })
  await signIn(page, leader.email)

  for (const path of [basis, study, phase]) {
    await page.goto(path)
    await expect(
      page.getByText("WS-01").or(page.getByText("CHK-01")).first()
    ).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
