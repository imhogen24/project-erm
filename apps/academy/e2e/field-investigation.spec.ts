import {
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  SOURCE_LOG,
} from "@/lib/tool-id"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"
import { sampleProblems } from "@/scripts/db/seed-problem"

import {
  makeReadyProject,
  openFieldInvestigation,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const screens = [INVESTIGATION_PLAN, SOURCE_LOG, INSTRUMENT_LOG]

async function makeInvestigation({ isFilled = true } = {}) {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })

  await saveAs(made.leader, made.project.id, PROBLEM_FILTER, sampleProblems)
  await saveAs(made.leader, made.project.id, RESEARCH_AIMS, sampleInquiry)
  await openFieldInvestigation(made)

  if (isFilled) {
    for (const [toolId, values] of [
      [INVESTIGATION_PLAN, samplePlan],
      [SOURCE_LOG, sampleSources],
      [INSTRUMENT_LOG, sampleInstruments],
    ] as const) {
      await saveAs(made.leader, made.project.id, toolId, values)
    }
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

async function type(page: Page, name: string, row: number, text: string) {
  await cell(page, name, row).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByRole("textbox").fill(text)
  await dialog.getByRole("button", { name: "Done" }).click()
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("the three screens start empty, on their least number of rows, with nothing in red", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation({ isFilled: false })

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INVESTIGATION_PLAN))
  await expect(total(page, "Objectives traced")).toHaveText("0 of 5")
  await expect(total(page, "Protocols cleared")).toHaveText("0 of 4")
  await expect(cell(page, "Trace Check", 1)).toHaveText("Incomplete")
  await expect(cell(page, "Gate Status", 1)).toHaveText("Hold")
  await expect(
    page.locator('[data-tone="bad"], [data-warns="true"]')
  ).toHaveCount(0)

  await page.goto(toolOf(project, SOURCE_LOG))
  await expect(total(page, "Sources verified")).toHaveText("0 of 5")
  await expect(total(page, "Limitations closed")).toHaveText("0 of 4")
  await expect(cell(page, "Audit Status", 1)).toHaveText("-")

  await page.goto(toolOf(project, INSTRUMENT_LOG))
  await expect(total(page, "Valid")).toHaveText("0")
  await expect(cell(page, "Calibration Status", 4)).toHaveText("-")
})

test("an unlocked plan and a place that is not safe show at once, and fail the check", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INVESTIGATION_PLAN))
  await expect(total(page, "Objectives traced")).toHaveText("5 of 5")

  await choose(page, "Plan Locked?", 3, "No")
  await expect(cell(page, "Trace Check", 3)).toHaveText("Incomplete")
  await expect(total(page, "Objectives traced")).toHaveText("4 of 5")
  await choose(page, "Safety Cleared?", 2, "No")
  await expect(cell(page, "Gate Status", 2)).toHaveText("Hold")
  await keeps(project.id, INVESTIGATION_PLAN, /"cleared":"No"/)

  await page.reload()
  await expect(total(page, "Protocols cleared")).toHaveText("3 of 4")
  await page.goto(`${project.path}/phases/04B`)
  await expect(checkRow(page, "CHK-01")).toContainText(
    "Not settled yet: INV-03, PRT-02."
  )
})

// Left over from an earlier issue: it emptied the list.
test("choosing the answer a required list already has keeps it, by keyboard and mouse", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INVESTIGATION_PLAN))

  const locked = cell(page, "Plan Locked?", 1)

  await locked.press("Enter")
  await expect(page.getByRole("option", { name: "Yes" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(locked).toHaveText("Yes")

  await choose(page, "Plan Locked?", 1, "Yes")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(locked).toHaveText("Yes")
  await expect(total(page, "Objectives traced")).toHaveText("5 of 5")
})

test("an expired instrument is red at once, and a new certificate replaces it", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INSTRUMENT_LOG))

  for (const [index, days] of ["272", "236", "103", "215", "319"].entries()) {
    await expect(cell(page, "Days Left", index + 1)).toHaveValue(days)
  }

  const interval = cell(page, "Interval (Days)", 3)
  const status = cell(page, "Calibration Status", 3)

  await interval.fill("0")
  await expect(
    page.getByText("Enter a whole number of days above 0.")
  ).toBeVisible()
  await expect(interval).toHaveAttribute("aria-invalid", "true")

  await interval.fill("60")
  await expect(
    page.getByText("Enter a whole number of days above 0.")
  ).toHaveCount(0)
  await expect(cell(page, "Next Cal Due", 3)).toHaveValue("30 Nov 2026")
  await expect(cell(page, "Days Left", 3)).toHaveValue("-17")
  await expect(status).toHaveText("EXPIRED — DO NOT DEPLOY")
  await expect(status).toHaveAttribute("data-tone", "bad")
  await expect(total(page, "Expired")).toHaveText("1")
  await keeps(project.id, INSTRUMENT_LOG, /"interval":60/)

  await page.goto(`${project.path}/phases/04B`)
  await expect(checkRow(page, "CHK-03")).toContainText(
    "Calibration expired: INS-03. Recalibrate it, or remove it."
  )

  await page.goto(toolOf(project, INSTRUMENT_LOG))
  await page.getByRole("button", { name: "Add row" }).click()
  await type(page, "Instrument Name & Model", 6, "Halogen Moisture Analyzer")
  await type(page, "Cal Cert ID", 6, "CAL-MST-2026-12")
  await cell(page, "Last Cal Date", 6).click()

  // Any day of an earlier month is before the report date.
  const calendar = page.getByRole("dialog")

  await calendar.getByRole("combobox").last().selectOption("2026")
  await calendar.getByRole("combobox").first().selectOption({ label: "Nov" })
  await calendar.getByRole("button", { name: /November 10th, 2026/ }).click()
  await cell(page, "Interval (Days)", 6).fill("180")
  await expect(cell(page, "Calibration Status", 6)).toHaveText("VALID — DEPLOY")

  await cell(page, "Recalibrated As", 3).click()
  await page.getByRole("option", { name: /^INS-06/ }).click()
  await expect(status).toHaveText("REPLACED")
  await expect(total(page, "Valid")).toHaveText("5")
  await expect(total(page, "Expired")).toHaveText("0")
  await keeps(project.id, INSTRUMENT_LOG, /"recalibratedAs":"INS-06"/)

  await page.goto(`${project.path}/phases/04B`)
  await expect(checkRow(page, "CHK-03")).toContainText("Passed")

  // A list that may stay empty lets go of its answer.
  await page.goto(toolOf(project, INSTRUMENT_LOG))
  await cell(page, "Recalibrated As", 3).press("Enter")
  await expect(page.getByRole("option", { name: /^INS-06/ })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Recalibrated As", 3)).toHaveText("Choose")
  await expect(status).toHaveText("EXPIRED — DO NOT DEPLOY")
})

test("a removed instrument leaves its picks wrong until they are changed", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INSTRUMENT_LOG))
  await page.getByRole("button", { name: "Remove INS-02" }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click()
  await expect(
    page.getByRole("button", { name: "Remove INS-03" })
  ).toBeFocused()
  await keeps(project.id, INSTRUMENT_LOG, /^(?!.*"id":"INS-02")/)

  await page.goto(toolOf(project, INVESTIGATION_PLAN))
  await expect(page.getByText("INS-02 is not one of the options")).toHaveCount(
    2
  )

  await cell(page, "Assigned Instrument", 5).click()
  await page.getByRole("checkbox", { name: /^INS-05:/ }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByText("INS-02 is not one of the options")).toHaveCount(
    1
  )
  await expect(cell(page, "Trace Check", 5)).toHaveText("Traced")
})

// Left over from an earlier issue: a list or text the app fills in was lighter than a
// number or a date.
test("every cell the app works out has the same ink", async ({ page }) => {
  const { project, leader } = await makeInvestigation()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, INSTRUMENT_LOG))

  const inks = await Promise.all(
    ["Next Cal Due", "Days Left", "Calibration Status"].map((name) =>
      cell(page, name, 1).evaluate((element) => {
        const { color, opacity } = getComputedStyle(element)

        return `${color} ${opacity}`
      })
    )
  )

  expect(new Set(inks).size).toBe(1)
})

test("the supervisor reads all three, with nothing to type in", async ({
  page,
}) => {
  const { project, supervisor } = await makeInvestigation()

  await signIn(page, supervisor.email)

  for (const [toolId, name, row] of [
    [INVESTIGATION_PLAN, "Sample Freq", "INV-01"],
    [SOURCE_LOG, "Origin / Author", "SRC-01"],
    [INSTRUMENT_LOG, "Cal Cert ID", "INS-01"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, name, 1)).not.toBeEditable()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(
      page.getByRole("button", { name: `Comments on ${row}` })
    ).toBeVisible()
  }
})

test("on a phone each row is a card, nothing scrolls sideways and a date fits its box", async ({
  page,
}) => {
  const { project, leader } = await makeInvestigation()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of screens) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }

    expect(
      await cell(page, "Last Cal Date", 1).evaluate(
        (button) => button.scrollWidth - button.clientWidth
      )
    ).toBeLessThanOrEqual(0)
  }
})
