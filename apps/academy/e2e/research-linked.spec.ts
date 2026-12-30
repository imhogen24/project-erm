import { and, eq } from "drizzle-orm"

import { projectPhases, projects, toolRecords } from "@/db/schema"
import { DESIGN_BASIS, RESEARCH_VAULT } from "@/lib/tool-id"
import { sampleResearchVault } from "@/scripts/db/research-closing-answers"
import { seedPaidFee } from "@/scripts/db/seed-paid-fee"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  joinProject,
  makePerson,
  makeReadyProject,
  makeStaff,
  NEXT_YEAR,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { agreeNewCalendar } from "./support/research-linked"
import { saved } from "./support/frame"
import { expect, test, type Page } from "./support/test"

test.describe.configure({ timeout: 180_000 })

test.use({ actionTimeout: 15_000 })

const LINE = "Flash-Drying Line for 1,000 kg/hr"

const PAID = "One linked design is paid for."

const row = (page: Page, id: string) =>
  page.getByRole("row").filter({ hasText: id })

const cell = (page: Page, table: string, name: string, at: number) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByLabel(`${name}, row ${at}`, { exact: true })

// Finished research with the handoffs of the sample and GHS 320 paid. How it gets there is
// in server/linked/research-results.test.ts.
async function makeFinishedResearch() {
  const made = await makeReadyProject({ output: "research" })
  const observer = await makePerson("Selorm Agbo", { persona: "lecturer" })
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const projectId = made.project.id

  await makeStaff(staff.email)
  await joinProject(projectId, made.leader, observer, "observer")

  const requestId = await withDatabase(async (database) => {
    const now = new Date()

    await database
      .insert(projectPhases)
      .values({ projectId, workbook: "04H", openedAt: now })
    await saveScreen({
      ctx: asPerson(database, made.leader),
      input: {
        projectId,
        toolId: RESEARCH_VAULT,
        values: {
          handoffs: sampleResearchVault.handoffs!,
          designTargets: sampleResearchVault.designTargets!,
          lineBasis: sampleResearchVault.lineBasis!,
        },
      },
    })
    await seedPaidFee(database, {
      projectId,
      payer: made.leader.id,
      paidAt: now,
      bought: "research_with_design",
    })
    await database
      .update(toolRecords)
      .set({ state: "locked" })
      .where(eq(toolRecords.projectId, projectId))
    await database
      .update(projectPhases)
      .set({ state: "approved", approvedAt: now })
      .where(
        and(
          eq(projectPhases.projectId, projectId),
          eq(projectPhases.workbook, "04H")
        )
      )

    const [finished] = await database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, projectId))
      .returning({ requestId: projects.requestId })

    return finished!.requestId
  })

  return { ...made, observer, staff, requestId }
}

test("a new line starts from research with the keyboard, filled in with what it found", async ({
  page,
}) => {
  const { project, leader, supervisor, observer, staff, requestId } =
    await makeFinishedResearch()

  const linked = `${project.path}/linked`

  await signIn(page, leader.email)
  await page.goto(linked)
  await expect(page.getByText(PAID)).toBeVisible()
  await expect(page.getByText("0 of 2 started")).toBeVisible()
  await expect(row(page, "HND-03")).toHaveCount(0)
  await row(page, "HND-02")
    .getByRole("link", { name: /^Start HND-02/ })
    .press("Enter")
  await expect(page.getByLabel("Project Title")).toHaveValue(LINE)
  await expect(page.getByLabel("Primary Problem Statement")).toHaveValue(
    /Still to solve: How long the mash must stay/
  )
  await page.getByLabel("Semester Duration (Weeks)").fill("20")
  await page.getByLabel("Target Defense / Submission Date").click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByLabel("Choose the Year").selectOption(String(NEXT_YEAR))
  await calendar.getByLabel("Choose the Month").selectOption({ label: "Nov" })
  await calendar.getByRole("button", { name: /Nov[a-z]* 15[a-z]*,/ }).click()
  await page.getByRole("button", { name: "Create project" }).press("Enter")
  await expect(
    page.getByRole("heading", { name: LINE, level: 1 })
  ).toBeVisible()

  const lineId = new URL(page.url()).pathname.split("/")[2]!
  const code = await agreeNewCalendar(lineId, leader, supervisor)

  // What became of it, on both pages of the research.
  await page.goto(linked)
  await expect(row(page, "HND-02")).toContainText("Started")
  await expect(
    page.getByText("Academy Free allows 1 active project.")
  ).toBeVisible()
  await expect(
    row(page, "HND-01").getByRole("button", { name: /^Start HND-01/ })
  ).toBeDisabled()
  await page.goto(`${project.path}/tools/${RESEARCH_VAULT}`)

  const status = page.locator('[data-tone="done"]', { hasText: code })

  await expect(status).toHaveText(`Started, ${code}`)

  // The design basis opens filled in, and the first save makes it the team's own.
  const basis = `/projects/${lineId}/tools/${DESIGN_BASIS}`
  const BASIS = "Process design basis & feedstock parameters"

  await page.goto(basis)

  for (const [index, value] of ["1000", "42", "12", ""].entries()) {
    await expect(cell(page, BASIS, "Nominal Value", index + 1)).toHaveValue(
      value
    )
    await expect(cell(page, BASIS, "Lock Status", index + 1)).toHaveText(
      "Pending"
    )
  }

  await expect(cell(page, BASIS, "Basis / Standard", 1)).toHaveValue(
    `From ${requestId}, HND-02`
  )
  await expect(
    cell(page, "Other design parameters", "Nominal Value", 2)
  ).toHaveValue("3.85")
  await expect(page.getByText("580 kg/hr")).toBeVisible()
  expect(await recordOf(lineId, DESIGN_BASIS)).toBeUndefined()
  await cell(page, BASIS, "Nominal Value", 1).fill("900")
  await expect(page.getByText("522 kg/hr")).toBeVisible()
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(cell(page, BASIS, "Nominal Value", 1)).toHaveValue("900")
  await expect(cell(page, BASIS, "Nominal Value", 2)).toHaveValue("42")

  // Nothing scrolls sideways on a phone.
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [linked, basis]) {
      await page.goto(path)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  // An observer hears nothing of the fee, and IMHOGEN's staff find no page.
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.context().clearCookies()
  await signIn(page, observer.email)
  await page.goto(linked)
  await expect(row(page, "HND-01")).toContainText("Waiting")
  await expect(page.getByText(/is paid for/)).toHaveCount(0)
  await page.context().clearCookies()
  await signIn(page, staff.email, "Supervisors to confirm")
  await page.goto(linked)
  await expect(page.getByText("Page not found")).toBeVisible()
})
