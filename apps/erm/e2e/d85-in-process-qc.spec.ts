import { expect, test, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const BATCH = "Main Chassis Frame"

const REWORK = "Was any rework required during this inspection?"

const CLEARED =
  "Is the structure cleared to proceed to the next fabrication stage (e.g. Coating)?"

// A Tier 1 project with D7.7 locked and a D8.4 traveler for the Main
// Chassis Frame, so D8.5 opens with that batch to inspect. Its Workshop
// Supervisor and QA Officer.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(qa.id, project.id, ["QA"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.4", "locked", {
    payload: { batchName: BATCH },
  })

  return { project, ws, qa }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  await page.goto(path, { waitUntil: "networkidle" })
}

async function choose(page: Page, label: string, option: string, exact = true) {
  await page.getByLabel(label, { exact }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const cell = (page: Page, column: string, row: number) =>
  page.getByLabel(`${column}, row ${row}`, { exact: true })

test("the WS asks for an inspection of a batch and the QA Officer clears it", async ({
  browser,
}) => {
  test.slow()

  const { project, ws, qa } = await setUp()
  const list = `/projects/${project.id}/tools/D8.5`

  const wsPage = await (await browser.newContext()).newPage()

  await pageFor(wsPage, ws.email, list)
  await wsPage.getByRole("button", { name: "New Inspection" }).click()
  await choose(wsPage, "Batch", BATCH)
  await wsPage.getByRole("button", { name: "Raise Inspection" }).click()
  await expect(wsPage).toHaveURL(/\?cycle=1$/)

  // The QA's table is greyed for the WS.
  await expect(cell(wsPage, "Actual Measured Value", 1)).toBeDisabled()

  await choose(wsPage, "QA Officer", qa.name, false)

  for (const [row, tolerance] of [
    "2000mm ± 2mm",
    "Max 3mm diff",
    "Continuous; no porosity",
    "Aligns with motor mount",
  ].entries()) {
    await cell(wsPage, "Tolerance / Spec", row + 1).fill(tolerance)
  }

  await expect(wsPage.getByText("✓ Saved")).toBeVisible()
  await wsPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(wsPage.getByText("Submitted.")).toBeVisible()

  const qaPage = await (await browser.newContext()).newPage()

  await pageFor(qaPage, qa.email, `${list}?cycle=1`)

  // The WS's table is greyed for the QA, and no row can be added.
  await expect(cell(qaPage, "Tolerance / Spec", 1)).toBeDisabled()
  await expect(qaPage.getByRole("button", { name: "Add row" })).toHaveCount(0)

  for (const row of [1, 2, 3, 4]) {
    await cell(qaPage, "Actual Measured Value", row).fill(`Reading ${row}`)
    await choose(qaPage, `Status, row ${row}`, row === 3 ? "REWORK" : "PASS")
  }

  await cell(qaPage, "QA Notes", 3).fill("Grind and re-weld joint A4")

  // A REWORK point clears only with the rework described.
  await choose(qaPage, REWORK, "No", false)
  await choose(qaPage, CLEARED, "Yes", false)
  await expect(qaPage.getByText("✓ Saved")).toBeVisible()
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(
    qaPage.getByText(
      "A point marked REWORK clears only with the rework and its corrective action in 3.0"
    )
  ).toBeVisible({ timeout: 30_000 })

  await choose(qaPage, REWORK, "Yes", false)
  await qaPage
    .getByLabel("If Yes, describe corrective action taken")
    .fill("Ground out the undercut and re-welded joint A4")
  await expect(qaPage.getByText("✓ Saved")).toBeVisible()
  await qaPage
    .getByRole("button", { name: "Sign QA Officer Signature" })
    .click()
  await expect(qaPage.getByText("Locked").first()).toBeVisible({
    timeout: 30_000,
  })

  // The list shows the batch cleared.
  await qaPage.goto(list, { waitUntil: "networkidle" })
  await expect(qaPage.getByText("Cleared")).toBeVisible()

  await qaPage.setViewportSize({ width: 375, height: 800 })
  await qaPage.goto(`${list}?cycle=1`, { waitUntil: "networkidle" })
  expect(await sidewaysScroll(qaPage)).toBeLessThanOrEqual(0)
})
