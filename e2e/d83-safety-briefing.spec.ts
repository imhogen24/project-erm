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

const SHIFT = "2027-07-05"

const DENIED =
  "Were any technicians denied entry to the floor due to PPE non-compliance?"

// A Tier 1 project whose 5 Jul 2027 shift has a locked D8.2 checklist, so
// D8.3 opens for that day. Its Workshop Supervisor and two technicians.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const joseph = await makePerson(`Joseph ${tag()}`)
  const akwasi = await makePerson(`Akwasi ${tag()}`)

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(joseph.id, project.id, ["T"])
  await giveRoles(akwasi.id, project.id, ["T"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.2", "locked", {
    payload: { shiftDate: SHIFT },
  })

  return { project, ws, joseph, akwasi }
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

// One technician's row: who, their task, and each piece of gear.
async function attend(
  page: Page,
  row: number,
  name: string,
  task: string,
  gloves = "Yes"
) {
  await choose(page, `Technician Name, row ${row}`, name)
  await page
    .getByLabel(`Assigned Task Role, row ${row}`, { exact: true })
    .fill(task)
  await choose(page, `Safety Glasses, row ${row}`, "Yes")
  await choose(page, `Welding Helmet, row ${row}`, "Yes")
  await choose(page, `Gloves, row ${row}`, gloves)
  await choose(page, `Steel Toe Boots, row ${row}`, "Yes")
}

test("the WS logs a shift's briefing, and it locks once every technician signs their row", async ({
  browser,
}) => {
  test.slow()

  const { project, ws, joseph, akwasi } = await setUp()
  const list = `/projects/${project.id}/tools/D8.3`
  const record = `${list}?cycle=1`

  const wsPage = await (await browser.newContext()).newPage()

  await pageFor(wsPage, ws.email, list)
  await expect(wsPage.getByText("No Shifts yet")).toBeVisible()

  // New Shift lists the days with a locked D8.2, as dates.
  await wsPage.getByRole("button", { name: "New Shift" }).click()
  await choose(wsPage, "Shift", "5 Jul 2027")
  await wsPage.getByRole("button", { name: "Start Shift" }).click()
  await expect(wsPage).toHaveURL(/\?cycle=1$/)

  await wsPage
    .getByLabel("Briefing Topic / Primary Risk")
    .fill("Hot work at the bandsaw")
  await attend(wsPage, 1, joseph.name, "Bandsaw cutting")
  await wsPage.getByRole("button", { name: "Add row" }).click()
  await attend(wsPage, 2, akwasi.name, "MIG welding", "No")

  // Gloves answered No turns that row red.
  await expect(wsPage.locator('[role="row"][data-warns]')).toHaveCount(1)

  await choose(wsPage, DENIED, "No", false)
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()

  await wsPage
    .getByRole("button", { name: "Sign Supervisor Signature" })
    .click()
  await expect(wsPage.getByText(`Signed by ${ws.name}`)).toBeVisible({
    timeout: 30_000,
  })
  await wsPage.getByRole("button", { name: "Submit for signatures" }).click()
  await expect(wsPage.getByText("Submitted.")).toBeVisible()

  // Only the technician a row names signs it, and nobody approves.
  await expect(
    wsPage.getByRole("button", { name: /^Sign Technician Signature/ })
  ).toHaveCount(0)
  await expect(wsPage.getByRole("button", { name: "Approve" })).toHaveCount(0)

  const josephPage = await (await browser.newContext()).newPage()

  await pageFor(josephPage, joseph.email, record)
  await expect(
    josephPage.getByRole("button", {
      name: "Sign Technician Signature, row 2",
    })
  ).toHaveCount(0)
  await josephPage
    .getByRole("button", { name: "Sign Technician Signature, row 1" })
    .click()
  await expect(josephPage.getByText(`Signed by ${joseph.name} on`)).toBeVisible(
    { timeout: 30_000 }
  )

  const akwasiPage = await (await browser.newContext()).newPage()

  await pageFor(akwasiPage, akwasi.email, record)
  await akwasiPage
    .getByRole("button", { name: "Sign Technician Signature, row 2" })
    .click()
  await expect(akwasiPage.getByText("Locked").first()).toBeVisible({
    timeout: 30_000,
  })

  // At 375px the rows stack, and nothing scrolls sideways.
  await akwasiPage.setViewportSize({ width: 375, height: 800 })
  await akwasiPage.reload()
  expect(await sidewaysScroll(akwasiPage)).toBeLessThanOrEqual(0)
})
