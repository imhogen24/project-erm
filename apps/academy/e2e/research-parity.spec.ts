import { eq } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { PASS, PENDING } from "@/lib/phase-audit"
import { RESEARCH_PARITY } from "@/lib/tool-id"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { lockProject } from "@/server/projects/with-project"

import {
  makePerson,
  makeStaff,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeProof } from "./support/proof"
import { expect, test, type Locator, type Page } from "./support/test"
import { makeResearchThesis } from "./support/thesis"

test.describe.configure({ timeout: 180_000 })

const INDEX = "Phase index"

const AUDITS = "Cross-phase audit"

const EXPLANATION = "Explanation or corrective action"

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const audit = (page: Page, id: string) =>
  table(page, AUDITS)
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const cell = (page: Page, name: string, row: number) =>
  table(page, AUDITS).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, RESEARCH_PARITY))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")

  if (text !== "") {
    await page.keyboard.type(text)
  }
}

async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

const pathsOf = ({ path }: { path: string }) => ({
  screen: `${path}/tools/${RESEARCH_PARITY}`,
  phase: `${path}/phases/04H`,
  skipped: `${path}/phases/04G`,
})

// A project with its rig approved, so that P8 is open and reads what was approved.
async function makeClosingResearch() {
  const made = await makeProof()
  const projectId = made.project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: made.supervisor.id, projectId }
      const now = new Date()

      await transaction
        .update(toolRecords)
        .set({ state: "locked" })
        .where(eq(toolRecords.projectId, projectId))
      await movePhase(by, {
        workbook: "04G",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04H", now })
    })
  })

  return made
}

async function fitsAPhone(page: Page, paths: string[]) {
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of paths) {
      await page.goto(path)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
}

const heading = (page: Page) =>
  page.getByRole("heading", { name: "P8.1 Parity & R&D Index" })

test("a team explains its open point with the keyboard alone, and both checks pass", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeClosingResearch()
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const { screen, phase } = pathsOf(project)

  await makeStaff(staff.email)
  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(heading(page)).toBeVisible({ timeout: 30_000 })

  // Before the chapters in the menu.
  await expect(
    page.getByRole("region", { name: "Thesis and closing" })
  ).toContainText(/Parity & R&D Index[\s\S]*Chapters/)
  await expect(total(page, "Phases verified")).toHaveText("7 of 7")
  await expect(total(page, "Phases skipped")).toHaveText("0")
  await expect(total(page, "Parity")).toHaveText("Not verified yet")

  const row = audit(page, "QA-04")

  await expect(row).toContainText("No rig criterion names: GAP-F04.")

  for (const number of [1, 2, 3, 4, 5]) {
    await expect(cell(page, "Team's check", number)).toContainText(PENDING)
    await pick(page, cell(page, "Team's check", number), PASS)
  }

  const missing = "Say something about each open point by its ID: GAP-F04."

  await expect(row).toContainText(missing)
  await type(page, cell(page, EXPLANATION, 4), "GAP-F041 is for later.")
  await expect(row).toContainText(missing)
  await type(page, cell(page, EXPLANATION, 4), "GAP-F04 is for later.")
  await expect(row).not.toContainText(missing)
  await expect(total(page, "Audits passed")).toHaveText("5 of 5")
  await expect(total(page, "Parity")).toHaveText("100% parity verified")

  // Fail asks what must be done, and Pass takes the message away again.
  await pick(page, cell(page, "Team's check", 1), "Fail")
  await expect(audit(page, "QA-01")).toContainText("Say what must be done.")
  await pick(page, cell(page, "Team's check", 1), PASS)
  await expect(audit(page, "QA-01")).not.toContainText("Say what must be done.")
  await keeps(project.id, /"GAP-F04 is for later."/)

  await page.reload()
  await expect(total(page, "Parity")).toHaveText("100% parity verified")
  await page.goto(phase)
  await expect(check(page, "G-8.1")).toContainText("7 of 7")
  await expect(check(page, "G-8.2")).toContainText("5 of 5")

  await fitsAPhone(page, [screen, phase])

  // The supervisor reads, and comments on an audit.
  const supContext = await browser.newContext()
  const supPage = await supContext.newPage()

  await signIn(supPage, supervisor.email)
  await supPage.goto(screen)
  await expect(cell(supPage, EXPLANATION, 4)).not.toBeEditable()
  await expect(cell(supPage, "Team's check", 4)).toBeDisabled()
  await supPage.getByRole("button", { name: /Comments on QA-04/i }).click()
  await supPage
    .getByRole("textbox", { name: /Comment/i })
    .fill("Who takes GAP-F04 over?")
  await supPage.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(supPage.getByText("Who takes GAP-F04 over?")).toBeVisible()
  await supContext.close()

  const staffContext = await browser.newContext()
  const staffPage = await staffContext.newPage()

  await signIn(staffPage, staff.email, "Supervisors to confirm or replace")
  await staffPage.goto(screen)
  await expect(staffPage.getByText("Page not found")).toBeVisible()
  await staffContext.close()
})

test("research that ended in P5 says why P6 and P7 were skipped, and answers three audits", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeResearchThesis()
  const { screen, phase, skipped } = pathsOf(project)
  const why = "P5: The idea is not feasible. The numbers are clear."

  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(heading(page)).toBeVisible({ timeout: 30_000 })

  const phases = table(page, INDEX).getByRole("row")

  await expect(phases.filter({ hasText: "P5 Feasibility" })).toContainText(
    "Verified, thesis only"
  )

  for (const name of ["P6 Experiments", "P7 Proof of concept"]) {
    await expect(phases.filter({ hasText: name })).toContainText("Skipped")
    await expect(phases.filter({ hasText: name })).toContainText(why)
  }

  for (const number of [3, 4]) {
    await expect(audit(page, `QA-0${number}`)).toContainText("Not needed")
    await expect(cell(page, EXPLANATION, number)).toHaveCount(0)
    await expect(cell(page, "Team's check", number)).toHaveCount(0)
  }

  for (const number of [1, 2, 5]) {
    await pick(page, cell(page, "Team's check", number), PASS)
  }

  await expect(total(page, "Audits passed")).toHaveText("3 of 3")
  await expect(total(page, "Phases skipped")).toHaveText("2")
  await expect(total(page, "Parity")).toHaveText("100% parity verified")
  await keeps(project.id, /"id":"QA-05"[^}]*"check":"Pass"/)

  await page.goto(phase)
  await expect(check(page, "G-8.1")).toContainText("5 of 5")
  await expect(check(page, "G-8.2")).toContainText("3 of 3")

  await page.goto(skipped)

  const box = page.getByRole("region", { name: "Skipped", exact: true })

  await expect(box).toContainText("The idea is not feasible")
  await expect(box.getByRole("link", { name: "P5 Feasibility" })).toBeVisible()
  await expect(box.getByRole("link", { name: "P5 Feasibility" })).toHaveCSS(
    "text-decoration-line",
    "underline"
  )
  await expect(box).toContainText("Why")
  await expect(box).toContainText("The numbers are clear.")
  await expect(box).toContainText(`by ${supervisor.name}`)

  await fitsAPhone(page, [screen, skipped])
})
