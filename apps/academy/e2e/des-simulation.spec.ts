import type { Workbook } from "@/db/workbook-list"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "@/scripts/db/seed-factory-layout"
import { atKnust, type SeedScreens } from "@/scripts/db/seed-data"
import {
  capacityRecords,
  mappingRecords,
} from "@/scripts/db/seed-process-phases"
import { fillScreens } from "@/scripts/db/seed-screens"
import { changeLimit } from "@/server/limits/change-limit"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { createFakeTransport } from "@imhogen/engine/email"

import { recordOf, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { makeProcessProject } from "./support/process"
import { expect, test, type Page } from "./support/test"

const CALIBRATION = "Baseline DES calibration & validation"

const SCENARIOS = "DES scenarios & sensitivity analysis"

const CHART = "Throughput of each scenario"

const SIMULATION = "03F-P6.3"

// A line with P1 and P2 approved, and the sheet's answers on every screen of P6.
async function makeSimulatedLine({ hasTarget = true } = {}) {
  const made = await makeProcessProject()
  const { project, leader, supervisor } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  await withDatabase(async (database) => {
    const fill = (records: SeedScreens["records"]) =>
      fillScreens(
        database,
        { projectId: project.id, requestId: project.id, records },
        async () => leader.id
      )

    const pass = (workbook: Workbook, next: Workbook) =>
      database.transaction(async (transaction) => {
        const by = { transaction, actor: supervisor.id, projectId: project.id }
        const now = new Date()

        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      })

    await fill(mappingRecords(writer))
    await pass("03A", "03B")
    await fill(capacityRecords(writer))
    await pass("03B", "03F")
    await fill(factoryLayoutRecords(writer))

    if (hasTarget) {
      await changeLimit({
        ctx: {
          database,
          actor: supervisor.id,
          transport: createFakeTransport(),
        },
        input: { projectId: project.id, ...sampleTargetThroughput },
      })
    }
  })

  return {
    ...made,
    screen: `${project.path}/tools/${SIMULATION}`,
    phase: `${project.path}/phases/03F`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const total = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const chart = (page: Page) =>
  page.getByRole("figure", { name: CHART, exact: true })

test("the errors, gains and chart follow the typing, and the checks name what is wrong", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, screen, phase } = await makeSimulatedLine()

  await signIn(page, leader.email)
  await page.goto(screen)

  for (const [id, approved, error] of [
    ["CAL-01", "533.33", "1.40%"],
    ["CAL-02", "48", "1.67%"],
    ["CAL-03", "-", "2.38%"],
    ["CAL-04", "271.5", "2.39%"],
  ] as const) {
    const each = row(page, CALIBRATION, id)

    await expect(each.getByLabel(/^Approved Figure/)).toHaveText(approved)
    await expect(each.getByLabel(/^Error \(%\)/)).toHaveText(error)
    await expect(each).toContainText("Pass")
  }

  await expect(total(page, "Largest error")).toHaveText("2.39%")
  await expect(total(page, "Calibrated")).toHaveText("4 of 4")
  await expect(total(page, "Scenarios that meet the target")).toHaveText(
    "3 of 4"
  )
  await expect(total(page, "Best scenario")).toHaveText("SCN-03, 1,210 kg/hr")
  await expect(chart(page)).toContainText("Below Target")

  // A model that is off proves nothing, at once.
  const leadTime = row(page, CALIBRATION, "CAL-04")
  const simulated = leadTime.getByLabel(/^DES Simulated/)

  await simulated.fill("250")
  await expect(leadTime.getByLabel(/^Error \(%\)/)).toHaveText("7.92%")
  await expect(leadTime).toContainText("Recalibrate")
  await expect(leadTime).toHaveClass(/warn-row/)

  for (const id of ["SCN-01", "SCN-02", "SCN-03", "SCN-04"]) {
    const each = row(page, SCENARIOS, id)

    await expect(each.getByLabel(/^Gain vs Base/)).toHaveText("-")
    await expect(each.getByLabel(/^Meets Target/)).toHaveText("-")
  }

  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, SIMULATION))?.payload)
    )
    .toMatch(/"simulated":250\b/)
  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-05")).toContainText(
    "More than 5% off: CAL-04 (7.92%)."
  )
  await expect(row(page, "Checks", "CHK-06")).toContainText(
    "Calibrate the model first."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // A mistake says so at its cell, and goes with it.
  await page.goto(screen)
  await simulated.fill("-1")
  await expect(leadTime).toContainText("Enter 0 or more.")
  await expect(simulated).toHaveAttribute("aria-invalid", "true")
  await simulated.fill("265")
  await expect(leadTime).not.toContainText("Enter 0 or more.")

  // Without a baseline there is no error, never 0%.
  const queue = row(page, CALIBRATION, "CAL-03")
  const baseline = queue.getByLabel(/^Baseline/)

  await baseline.fill("")
  await expect(queue.getByLabel(/^Error \(%\)/)).toHaveText("-")
  await baseline.fill("0")
  await expect(queue).toContainText("Must be more than 0")
  await baseline.fill("4.2")
  await expect(queue).not.toContainText("Must be more than 0")
  await expect(total(page, "Calibrated")).toHaveText("4 of 4")

  // Removed with the keyboard, which goes on at the next row.
  await page.getByRole("button", { name: "Remove SCN-02" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(page.getByText("Add at least 4 rows.")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Remove SCN-03" })
  ).toBeFocused()
  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await expect(row(page, SCENARIOS, "SCN-05")).toBeVisible()
  await expect(page.getByText("Add at least 4 rows.")).toHaveCount(0)
})

test("the supervisor types nothing, comments on rows and sets both limits", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { supervisor, project, screen, phase } = await makeSimulatedLine({
    hasTarget: false,
  })

  await signIn(page, supervisor.email)
  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-06")).toContainText(
    "The target throughput is not set. Ask your supervisor to set it."
  )

  await page.goto(screen)
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("spinbutton").and(page.locator(":enabled"))
  ).toHaveCount(0)

  for (const id of ["CAL-03", "SCN-02"]) {
    await page.getByRole("button", { name: `Comments on ${id}` }).click()

    const panel = page.getByRole("dialog")

    await panel.getByRole("textbox").fill(`Check ${id} again.`)
    await panel.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(panel.getByText(`Check ${id} again.`)).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(panel).toHaveCount(0)
  }

  const record = await recordOf(project.id, SIMULATION)
  const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

  expect(pdf.ok()).toBe(true)

  await page.goto(`${project.path}/limits`)

  const change = async (name: string, value: string) => {
    await page
      .getByRole("button", { name: `Change ${name.toLowerCase()}`, exact: true })
      .click()

    const dialog = page.getByRole("dialog")

    await dialog.getByLabel("Value").fill(value)
    await dialog.getByLabel("Why").fill("Agreed with the plant.")
    await dialog.getByRole("button", { name: "Save" }).click()

    return dialog
  }

  const refused = await change("Simulation error limit", "6")

  await expect(refused).toContainText("Enter a number from 0.1 to 5.")
  await refused.getByLabel("Value").fill("2")
  await expect(refused).not.toContainText("Enter a number from 0.1 to 5.")
  await refused.getByRole("button", { name: "Save" }).click()
  await expect(refused).toHaveCount(0)
  await expect(await change("Target throughput", "1,100")).toHaveCount(0)

  await page.goto(screen)

  for (const id of ["CAL-03", "CAL-04"]) {
    await expect(row(page, CALIBRATION, id)).toContainText("Recalibrate")
  }

  await expect(row(page, CALIBRATION, "CAL-01")).toContainText("Pass")
  await expect(
    row(page, SCENARIOS, "SCN-03").getByLabel(/^Target/)
  ).toHaveValue("1,100")
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { leader, screen } = await makeSimulatedLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(screen)
    await expect(
      page.locator("main").getByText("SCN-03", { exact: true }).first()
    ).toBeVisible()
    await expect(chart(page)).toBeVisible()
    await expect(page.getByRole("columnheader", { name: "Calib ID" })).toBeHidden()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
