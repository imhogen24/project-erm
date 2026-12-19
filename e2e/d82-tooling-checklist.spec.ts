import { expect, test, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makePerson,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

const AUTHORIZED =
  "Is the shop floor equipment fully verified and authorized for the active shift?"

// A Tier 1 project whose D7.7 ledger the LO approved, which opens Workbook
// 8. Its Workshop Supervisor and PM.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const pm = await makePerson(`Ama ${tag()}`)

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(pm.id, project.id, ["PM"])
  await addRecord(project.id, "D7.7", "locked")

  return { project, ws, pm }
}

async function pageFor(page: Page, email: string, path: string) {
  await signIn(page, email)
  // The first visit compiles the page, so wait for it to hydrate.
  await page.goto(path, { waitUntil: "networkidle" })
}

// A required question's label carries its * mark, so it is matched loosely;
// a row's label exactly, so row 1 is never row 10.
async function choose(page: Page, label: string, option: string, exact = true) {
  await page.getByLabel(label, { exact }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

// New Shift, then the shift's day from the calendar inside the dialog.
async function startShift(page: Page, day: string) {
  const [year, month] = day.split("-").map(Number)

  await page.getByRole("button", { name: "New Shift" }).click()
  await page.getByLabel("Shift", { exact: true }).click()

  const calendar = page.getByRole("dialog").last()

  await calendar.getByLabel("Choose the Year").selectOption(String(year))
  await calendar.getByLabel("Choose the Month").selectOption(String(month! - 1))
  await calendar.locator(`td[data-day="${day}"]`).getByRole("button").click()
  await page.getByRole("button", { name: "Start Shift" }).click()
}

test("the WS checks the shop floor for a shift, signs and locks it, one per day", async ({
  browser,
}) => {
  test.slow()

  const { project, ws, pm } = await setUp()
  const list = `/projects/${project.id}/tools/D8.2`

  const wsPage = await (await browser.newContext()).newPage()

  await pageFor(wsPage, ws.email, list)
  await expect(wsPage.getByText("No Shifts yet")).toBeVisible()

  await startShift(wsPage, "2027-07-05")
  await expect(wsPage).toHaveURL(/\?cycle=1$/)

  // 2.0 starts on the sheet's five checks.
  await expect(
    wsPage.getByLabel("Equipment Category, row 3", { exact: true })
  ).toHaveValue("Cutting (Bandsaw/Grinders)")

  await wsPage.getByLabel("Project / Cell Area").fill("Heavy Welding Bay 1")

  for (const row of [1, 2, 3, 4, 5]) {
    await choose(wsPage, `Status, row ${row}`, row === 3 ? "Fail" : "Pass")
  }

  await choose(wsPage, AUTHORIZED, "Yes", false)
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()

  // A Fail needs the corrective action taken.
  await wsPage.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(wsPage.getByText("Say what was done to fix it")).toBeVisible()

  await wsPage
    .getByLabel("Corrective Action Taken, row 3", { exact: true })
    .fill("Replaced the cracked blade")
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()
  await wsPage
    .getByRole("button", { name: "Sign Supervisor Signature" })
    .click()
  await expect(wsPage.getByText(`Signed by ${ws.name}`)).toBeVisible({
    timeout: 30_000,
  })
  await wsPage.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(wsPage.getByText("Locked").first()).toBeVisible()

  // The list shows the shift locked, and refuses a second one that day.
  await wsPage.getByRole("link", { name: "All Shifts" }).click()
  await expect(
    wsPage
      .getByRole("region", { name: "Shifts" })
      .getByText("5 Jul 2027")
      .first()
  ).toBeVisible()

  await startShift(wsPage, "2027-07-05")
  await expect(
    wsPage.getByText("There is already a Shift for 2027-07-05")
  ).toBeVisible()

  const pmPage = await (await browser.newContext()).newPage()

  await pageFor(pmPage, pm.email, list)
  await expect(pmPage.getByText("5 Jul 2027").first()).toBeVisible()
  await expect(pmPage.getByRole("button", { name: "New Shift" })).toHaveCount(0)

  // At 375px the list stacks, and nothing scrolls sideways.
  await pmPage.setViewportSize({ width: 375, height: 800 })
  await pmPage.reload()
  expect(await sidewaysScroll(pmPage)).toBeLessThanOrEqual(0)
})
