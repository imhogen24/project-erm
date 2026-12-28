import { z } from "zod"

import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  SOURCE_LOG,
} from "@/lib/tool-id"
import {
  sampleParameters,
  sampleReadings,
} from "@/scripts/db/seed-field-readings"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"

import {
  makeReadyProject,
  openFieldInvestigation,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

async function makeReadings({ instruments = sampleInstruments } = {}) {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })

  await openFieldInvestigation(made)

  for (const [toolId, values] of [
    [INVESTIGATION_PLAN, samplePlan],
    [SOURCE_LOG, sampleSources],
    [INSTRUMENT_LOG, instruments],
    [FIELD_LOG, sampleReadings],
    [DATA_REPORT, sampleParameters],
  ] as const) {
    await saveAs(made.leader, made.project.id, toolId, values)
  }

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

async function choose(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

const summaryLine = (page: Page, section: string) =>
  page
    .getByRole("table", { name: "Phase 2 executive summary" })
    .getByRole("row")
    .filter({ hasText: section })

test("a flag is open until it says how it was settled, and is kept after a reload", async ({
  page,
}) => {
  const { project, leader } = await makeReadings()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, FIELD_LOG))
  await expect(total(page, "Verified readings")).toHaveText("8")
  await expect(total(page, "Flags not settled")).toHaveText("0")
  await expect(total(page, "Estimates")).toHaveText("0")
  // No row uses it until its reading is flagged.
  await expect(cell(page, "How the Flag Was Settled", 2)).toHaveCount(0)

  await choose(page, "QA / Evidence Status", 2, "Flagged — Outlier")
  await expect(total(page, "Flags not settled")).toHaveText("1")
  await expect(total(page, "Verified readings")).toHaveText("7")
  await keeps(project.id, FIELD_LOG, /Flagged — Outlier/)

  await page.goto(`${project.path}/phases/04B`)
  await expect(checkRow(page, "CHK-04")).toContainText(
    "Flags to settle: MEA-02."
  )

  await page.goto(toolOf(project, FIELD_LOG))
  await cell(page, "How the Flag Was Settled", 2).press("Enter")

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("textbox").fill("Lamp left on beside the sensor.")
  await dialog.getByRole("button", { name: "Done" }).click()
  await expect(cell(page, "How the Flag Was Settled", 2)).toBeFocused()
  await expect(total(page, "Flags not settled")).toHaveText("0")
  await expect(total(page, "Verified readings")).toHaveText("7")
  await keeps(project.id, FIELD_LOG, /Lamp left on/)

  await page.reload()
  await expect(cell(page, "How the Flag Was Settled", 2)).toHaveValue(
    "Lamp left on beside the sensor."
  )
})

test("a time shows whole beside its icon on a desktop", async ({ page }) => {
  const { project, leader } = await makeReadings()

  await signIn(page, leader.email)

  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(toolOf(project, FIELD_LOG))

    const time = cell(page, "Time", 1)

    await time.fill("22:45")
    await expect(time).toHaveValue("22:45")

    const { has, needs } = await time.evaluate((input) => {
      const has = input.getBoundingClientRect().width

      // As wide as its icon, its padding and the time together.
      input.style.width = "max-content"

      return { has, needs: input.getBoundingClientRect().width }
    })

    expect(needs).toBeGreaterThan(80)
    expect(has).toBeGreaterThanOrEqual(needs)
  }
})

test("a reading whose calibration ran out says so, until another instrument is picked", async ({
  page,
}) => {
  const expired = z
    .array(z.record(z.string(), z.json()))
    .parse(sampleInstruments.instruments)
    .map((row, index) => (index === 2 ? { ...row, interval: 60 } : row))

  const { project, leader } = await makeReadings({
    instruments: { ...sampleInstruments, instruments: expired },
  })

  const says = "The calibration of INS-03 ran out on 30 Nov 2026."

  await signIn(page, leader.email)
  await page.goto(toolOf(project, FIELD_LOG))
  await expect(page.getByText(says)).toHaveCount(2)
  await expect(cell(page, "Instrument", 6)).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(total(page, "Verified readings")).toHaveText("6")

  await cell(page, "Instrument", 6).click()
  await page.getByRole("option", { name: /^INS-04:/ }).click()
  await expect(cell(page, "Instrument", 6)).toHaveText("INS-04")
  await expect(page.getByText(says)).toHaveCount(1)
  await expect(cell(page, "Instrument", 6)).not.toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(total(page, "Verified readings")).toHaveText("7")
})

test("the parameters follow the typing, and the summary is only read", async ({
  page,
}) => {
  const { project, leader } = await makeReadings()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, DATA_REPORT))

  for (const [index, [mean, spread]] of [
    ["677.5", "236.88"],
    ["105.2", "52.04"],
    ["16.5", "-"],
    ["27.8", "23.19"],
    ["19.8", "-"],
  ].entries()) {
    await expect(cell(page, "Mean Value", index + 1)).toHaveText(mean!)
    await expect(cell(page, "Spread (±)", index + 1)).toHaveText(spread!)
  }

  await expect(total(page, "Parameters verified")).toHaveText("5 of 5")
  await expect(total(page, "Total samples")).toHaveText("8")

  for (const section of [
    "Investigation Plan",
    "Source & Gap Audit",
    "ISO 10012 Calibration",
    "Field Data & Summary",
  ]) {
    await expect(summaryLine(page, section)).toContainText("Passed")
    await expect(
      summaryLine(page, section).locator("input, textarea, button")
    ).toHaveCount(0)
  }

  const most = cell(page, "Max Target", 3)
  const gate = cell(page, "Verification Gate", 3)

  await most.fill("11")
  await expect(
    page.getByText("Enter a number that is not below Min Target.")
  ).toBeVisible()
  await expect(most).toHaveAttribute("aria-invalid", "true")
  await expect(gate).toHaveText("-")

  await most.fill("16")
  await expect(
    page.getByText("Enter a number that is not below Min Target.")
  ).toHaveCount(0)
  await expect(gate).toHaveText("Out of Band")
  await expect(gate).toHaveAttribute("data-tone", "bad")
  await expect(summaryLine(page, "Field Data & Summary")).toContainText(
    "Failed"
  )
  await keeps(project.id, DATA_REPORT, /"max":16[,}]/)

  await page.goto(`${project.path}/phases/04B`)
  await expect(checkRow(page, "CHK-05")).toContainText(
    "Not verified: DAT-03. Check the readings and the targets."
  )
})

test("the supervisor reads both screens, with nothing to type in", async ({
  page,
}) => {
  const { project, supervisor } = await makeReadings()

  await signIn(page, supervisor.email)

  for (const [toolId, name, row] of [
    [FIELD_LOG, "Raw Value", "MEA-01"],
    [DATA_REPORT, "Min Target", "DAT-01"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).not.toBeEditable()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: `Comments on ${row}` })
    ).toBeVisible()
  }

  await page.goto(`${project.path}/limits`)
  await expect(
    page.getByRole("row").filter({ hasText: "Minimum field readings" })
  ).toContainText("Field investigation")
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeReadings()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [FIELD_LOG, DATA_REPORT]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
