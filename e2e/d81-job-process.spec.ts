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

const ROADBLOCKS =
  "Did any machine breakdowns or material shortages prevent task completion today?"

const VERIFIED =
  "Are all completed tasks physically verified against the engineering drawings?"

// A Tier 1 project whose 5 Jul 2027 shift has a locked D8.2 checklist and
// a locked D8.3 briefing of two technicians, so D8.1 opens for that day.
// Its Workshop Supervisor and Lead Engineer.
async function setUp() {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const le = await makeQualified(`Efua ${tag()}`, ["LE"])
  const joseph = await makePerson(`Joseph ${tag()}`)
  const akwasi = await makePerson(`Akwasi ${tag()}`)

  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(joseph.id, project.id, ["T"])
  await giveRoles(akwasi.id, project.id, ["T"])
  await addRecord(project.id, "D7.7", "locked")
  await addRecord(project.id, "D8.2", "locked", {
    payload: { shiftDate: SHIFT },
  })
  await addRecord(project.id, "D8.3", "locked", {
    payload: {
      shiftDate: SHIFT,
      attendance: [{ technician: joseph.name }, { technician: akwasi.name }],
    },
  })

  return { project, ws, le, joseph, akwasi }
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

async function type(page: Page, label: string, text: string) {
  await page.getByLabel(label, { exact: true }).fill(text)
}

// One task: what, to which drawing, who, on what and for how long. A task
// starts Pending; `done` marks it Done.
async function task(
  page: Page,
  row: number,
  { what, who, done = false }: { what: string; who: string; done?: boolean }
) {
  await type(page, `Task Description, row ${row}`, what)
  await type(page, `Reference Drawing #, row ${row}`, "DWG-101-A")
  await choose(page, `Assigned Technician / Welder, row ${row}`, who)
  await type(page, `Required Machinery, row ${row}`, "Bandsaw")
  await page
    .getByLabel(`Allocated Time (Hrs), row ${row}`, { exact: true })
    .fill("2.0")
  await expect(
    page.getByLabel(`Status, row ${row}`, { exact: true })
  ).toHaveText("Pending")

  if (done) {
    await choose(page, `Status, row ${row}`, "Done")
  }
}

test("the WS signs off each finished task on the shift's work order, and the LE approves it", async ({
  browser,
}) => {
  test.slow()

  const { project, ws, le, joseph, akwasi } = await setUp()
  const list = `/projects/${project.id}/tools/D8.1`
  const record = `${list}?cycle=1`

  const wsPage = await (await browser.newContext()).newPage()

  await pageFor(wsPage, ws.email, list)
  await expect(wsPage.getByText("No Shifts yet")).toBeVisible()

  // New Shift lists the days with a locked D8.3, as dates.
  await wsPage.getByRole("button", { name: "New Shift" }).click()
  await choose(wsPage, "Date of Work", "5 Jul 2027")
  await wsPage.getByRole("button", { name: "Start Shift" }).click()
  await expect(wsPage).toHaveURL(/\?cycle=1$/)

  await wsPage
    .getByLabel("Target Output for Shift")
    .fill("Complete main chassis welding")
  await task(wsPage, 1, {
    what: "Cut 50x50mm RHS to 2m lengths",
    who: joseph.name,
    done: true,
  })

  // Once the Done task is saved, the WS signs it off in its row.
  const signOff = wsPage.getByRole("button", {
    name: "Sign Supervisor Sign-off, row 1",
  })

  await signOff.click({ timeout: 30_000 })
  await expect(wsPage.getByText(`Signed by ${ws.name} on`)).toBeVisible({
    timeout: 30_000,
  })

  // Another task, Pending, has no Sign, and the first keeps its sign-off.
  await wsPage.getByRole("button", { name: "Add row" }).click()
  await task(wsPage, 2, {
    what: "Tack weld the base frame",
    who: akwasi.name,
  })
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()
  await expect(
    wsPage.getByRole("button", { name: "Sign Supervisor Sign-off, row 2" })
  ).toHaveCount(0)
  await expect(wsPage.getByText(`Signed by ${ws.name} on`)).toBeVisible()

  // A breakdown asks for its details.
  await choose(wsPage, ROADBLOCKS, "Yes", false)
  await wsPage
    .getByLabel("Details / Escalation Notes")
    .fill("The MIG welder's wire feed jammed")
  await choose(wsPage, VERIFIED, "Yes", false)
  await expect(wsPage.getByText("✓ Saved")).toBeVisible()

  await wsPage
    .getByRole("button", { name: "Sign Supervisor Signature" })
    .click()
  await expect(
    wsPage.getByRole("button", { name: "Sign Supervisor Signature" })
  ).toHaveCount(0, { timeout: 30_000 })
  await wsPage.getByRole("button", { name: "Submit for approval" }).click()
  await expect(wsPage.getByText("Submitted.")).toBeVisible()

  const lePage = await (await browser.newContext()).newPage()

  // The task's sign-off carries its time; the signature field only the day.
  await pageFor(lePage, le.email, record)
  await expect(
    lePage.getByText(new RegExp(`^Signed by ${ws.name} on .+, \\d{2}:\\d{2}$`))
  ).toBeVisible()
  await lePage.getByRole("button", { name: "Approve" }).click()
  await expect(lePage.getByText("Locked").first()).toBeVisible({
    timeout: 30_000,
  })

  // At 375px the rows stack, and nothing scrolls sideways.
  await lePage.setViewportSize({ width: 375, height: 800 })
  await lePage.reload()
  expect(await sidewaysScroll(lePage)).toBeLessThanOrEqual(0)
})
