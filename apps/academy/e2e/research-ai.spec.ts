import {
  ANALYSIS_AND_NCR,
  DATA_REPORT,
  DOE_PLAN,
  FIELD_LOG,
  INSTRUMENT_LOG,
  POC_EVAL,
  PRE_TEST,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RAW_TEST_DATA,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"

import { putOnPlan, sidewaysScroll, signIn } from "./support/data"
import {
  makeFailedTrial,
  makeOddReading,
  makeRunLeftOut,
} from "./support/research-ai"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 150_000 })

const box = (page: Page) =>
  page.getByRole("region", { name: /^AI suggestions, \d+$/ })

const waits = (page: Page, count: number) =>
  expect(
    page.getByRole("heading", { name: `AI suggestions, ${count}`, exact: true })
  ).toBeVisible()

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI", exact: true })

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const hasNoHelper = async (page: Page, tools: string, toolIds: string[]) => {
  for (const toolId of toolIds) {
    await page.goto(`${tools}/${toolId}`)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(checkButton(page)).toHaveCount(0)
  }
}

const READINGS = "Timestamped field & lab readings"

test("a reading far from the others goes once it is flagged, or typed again", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeOddReading()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.goto(`${tools}/${INSTRUMENT_LOG}`)
  await waits(page, 1)
  await expect(checkButton(page)).toBeVisible()
  await expect(box(page)).toContainText(
    "INS-03 has 9 days left. Its calibration runs out on 26 Dec 2026."
  )

  await page.goto(`${tools}/${FIELD_LOG}`)
  await waits(page, 2)
  await expect(box(page)).toContainText(
    "MEA-12 is 84 °C. The 5 readings of this kind lie around 68.4 °C."
  )
  await expect(box(page)).toContainText("INS-02 goes up to 30 m/s.")

  const odd = row(page, READINGS, "MEA-12")

  await odd.getByLabel(/^Raw Value/).fill("69")
  await waits(page, 1)
  await odd.getByLabel(/^Raw Value/).fill("84")
  await waits(page, 2)

  // The keyboard alone.
  await odd
    .getByRole("combobox", { name: /^QA \/ Evidence Status/ })
    .press("Enter")
  await page.getByRole("option", { name: "Flagged — Outlier" }).press("Enter")
  await waits(page, 1)
  await expect(box(page)).not.toContainText("MEA-12")

  await hasNoHelper(page, tools, [DATA_REPORT])

  await signIn(page, supervisor.email)
  await page.goto(`${tools}/${INSTRUMENT_LOG}`)
  await waits(page, 1)
  await expect(checkButton(page)).toHaveCount(0)
  await expect(box(page).getByRole("button")).toHaveCount(0)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await signIn(page, leader.email)
  await hasNoHelper(page, tools, [INSTRUMENT_LOG, FIELD_LOG])
})

test("a level that was not reached leads to its cell in the grid, also on a phone", async ({
  page,
}) => {
  const { project, leader } = await makeRunLeftOut()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.goto(`${tools}/${PRE_TEST}`)
  await waits(page, 2)
  await expect(box(page)).toContainText(
    "UNC-04 has a relative uncertainty of 4.16%. The limit is 3.5%. Its larger part is Type B, 0.8."
  )
  await expect(box(page)).toContainText("58°C max guard")
  await row(page, "Measurement uncertainty budget", "UNC-04")
    .getByLabel(/^Type B/)
    .fill("0.4")
  await waits(page, 1)
  await expect(box(page)).not.toContainText("UNC-04")

  const level = () =>
    page
      .getByRole("region", { name: "Levels reached", exact: true })
      .getByLabel("FAC-01 Level, RUN-08", { exact: true })
      // The table and the cards of a phone are both on the page.
      .filter({ visible: true })

  for (const size of [
    { width: 1280, height: 900 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(size)
    await page.goto(`${tools}/${RAW_TEST_DATA}`)
    await waits(page, 2)
    await expect(box(page)).toContainText(
      "RUN-08 reached 141 °C for FAC-01. The plan says 150 °C."
    )

    // A phone shows one factor at a time, here another one.
    if (size.width === 375) {
      await page
        .getByRole("group", { name: "Factor to show" })
        .getByRole("button", { name: "FAC-02" })
        .first()
        .click()
      await expect(level()).toHaveCount(0)
    }

    await box(page)
      .getByRole("button", { name: "FAC-01, RUN-08, Level", exact: true })
      .press("Enter")
    await expect(level()).toBeFocused()
    await expect(level()).toBeInViewport()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  await level().fill("149.9")
  await waits(page, 1)
  await expect(box(page)).toContainText("too high for our target")

  await hasNoHelper(page, tools, [DOE_PLAN, ANALYSIS_AND_NCR])
})

test("a failed trial has the advice of the AI, and a critical issue only the app's own", async ({
  page,
}) => {
  const { project, leader } = await makeFailedTrial()
  const tools = `${project.path}/tools`

  await signIn(page, leader.email)
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(`${tools}/${PROOF_AND_BOUNDARY}`)
  await waits(page, 1)
  await expect(box(page)).toContainText("Run the full plant")
  expect(await sidewaysScroll(page)).toBe(0)

  await page.goto(`${tools}/${TRIAL_LOG}`)
  await waits(page, 2)
  expect(await sidewaysScroll(page)).toBe(0)
  await expect(box(page)).toContainText(
    "TRL-04 does not meet DEM-02: 13.1 % WB, at most 12.5."
  )
  await expect(box(page)).toContainText(
    "Check whether mash bridged at the feeder."
  )
  await expect(box(page)).toContainText("Repair it, test again, then close it.")

  const switchOff = "Switch the rig off. Repair it and inspect it again."

  await expect(box(page)).not.toContainText(switchOff)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.emulateMedia({ colorScheme: "light" })
  await row(page, "Technical issues & benchtop modification log", "ISS-P02")
    .getByRole("combobox", { name: /^Impact/ })
    .press("Enter")
  await page.getByRole("option", { name: "Critical" }).press("Enter")
  await expect(box(page)).toContainText(switchOff)

  await page
    .getByRole("table", { name: "Readings", exact: true })
    .getByRole("row")
    .filter({ hasText: "TRL-04" })
    .getByLabel(/DEM-02.*Reading/)
    .fill("12.4")
  await waits(page, 1)
  await expect(box(page)).not.toContainText("TRL-04 does not meet")

  await box(page)
    .getByRole("button", { name: /Dismiss: Issue still open/ })
    .press("Enter")
  await expect(box(page)).toHaveCount(0)

  await hasNoHelper(page, tools, [RIG_AND_BOM, PRE_TRIAL, POC_EVAL])
})
