import { shownDay } from "@imhogen/engine/fields/shown-day"

import { personProjectRoles } from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { readPhase } from "@/server/phases/read-phase"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { approveChapters, tickReleases } from "@/server/phases/testing-thesis"
import { AUDIT_ROWS } from "@/workbooks/02G/parity-tables"

import { settleClosingFee } from "./support/closing-fee"
import { asPerson, sidewaysScroll, signIn, withDatabase } from "./support/data"
import { expect, test, type Page } from "./support/test"
import { fillLock, makeThesis } from "./support/thesis"

const CHAPTERS = {
  "P7.1": {
    audits: AUDIT_ROWS.map((row) => ({
      ...row,
      check: "Pass",
      explanation: "",
    })),
  },
  ...Object.fromEntries(
    [
      "CH-01",
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
      "CH-09",
      "CH-10",
    ].map((id) => [
      id,
      { sections: [{ heading: "Summary", text: "It works." }], pages: 3 },
    ])
  ),
}

async function makeSubmittedFinalPhase() {
  const made = await makeThesis(CHAPTERS)

  await fillLock(made)

  const { project, leader, supervisor } = made
  const at = { projectId: project.id, workbook: "02G" as const }

  await withDatabase(async (database) => {
    await database
      .insert(personProjectRoles)
      .values([
        { projectId: project.id, personId: leader.id, role: "DE" },
        { projectId: project.id, personId: leader.id, role: "AN" },
        { projectId: project.id, personId: leader.id, role: "CA" },
        { projectId: project.id, personId: leader.id, role: "TE" },
      ])
      .onConflictDoNothing()

    await tickReleases(database, {
      projectId: project.id,
      workbook: "02G",
      by: leader.id,
      at: new Date(),
    })

    await approveChapters(database, {
      projectId: project.id,
      track: "AC-PD",
      by: supervisor.id,
      at: new Date(),
    })

    const ctx = asPerson(database, leader)
    const { version } = await readPhase({ ctx, input: at })

    for (const role of ["PL", "DE", "CA"] as const) {
      await signPhase({
        ctx,
        input: { ...at, role, version, comment: "" },
      })
    }

    await submitPhase({ ctx, input: at })
    await settleClosingFee(database, project.id)
  })

  return made
}

const dialog = (page: Page) => page.getByRole("dialog")

test("the supervisor gives final approval with the keyboard, Overview updates, and the finished project is read only for the team", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedFinalPhase()

  // Supervisor sees Give final approval on P7, and nothing holds it back.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/02G`)
  await expect(
    page.getByRole("heading", { name: "P7 Thesis and closing" })
  ).toBeVisible({ timeout: 30_000 })

  const giveButton = page.getByRole("button", {
    name: "Give final approval",
    exact: true,
  })

  await expect(giveButton).toBeVisible()
  await expect(page.locator("main")).not.toContainText(/closing fee/i)

  // Open and confirm with the keyboard alone.
  await giveButton.focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page)).toContainText(
    "Give P7 Thesis and closing its final approval?"
  )
  await expect(dialog(page)).toContainText(
    "This finishes the project. Nothing in it can be changed afterwards."
  )

  const confirm = dialog(page).getByRole("button", {
    name: "Give final approval",
    exact: true,
  })

  await confirm.focus()
  await page.keyboard.press("Enter")
  await page.waitForURL("**/reviews", { timeout: 30_000 })

  // Overview shows Finished with today's date and supervisor name, no Close project, every phase Approved.
  await page.goto(project.path)
  await expect(page.getByText("Finished", { exact: true })).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.getByText(
      `Final approval ${shownDay(dayOf(new Date()))}, ${supervisor.name}`,
      { exact: true }
    )
  ).toBeVisible()
  await expect(page.getByRole("button", { name: "Close project" })).toHaveCount(
    0
  )

  // Nothing is next on it.
  await expect(page.getByRole("region", { name: "What is next" })).toHaveCount(
    0
  )

  const phasesTable = page.getByRole("table", { name: "Phases" })
  const rows = phasesTable.getByRole("row")

  await expect(rows).toHaveCount(8) // header + 7 phases

  for (let i = 1; i <= 7; i += 1) {
    await expect(rows.nth(i)).toContainText("Approved")
  }

  // Check dark mode and 375px width have no sideways scroll.
  await page.emulateMedia({ colorScheme: "dark" })
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)

  await page.emulateMedia({ colorScheme: "light" })
  expect(await sidewaysScroll(page)).toBe(0)

  // Leader sees Finished in Your projects, read-only subpages, open screens/thesis, and can start a new project.
  const studentContext = await browser.newContext()
  const studentPage = await studentContext.newPage()

  try {
    await signIn(studentPage, leader.email)
    await expect(
      studentPage.getByRole("main").getByRole("link", { name: project.title })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByText("Finished", { exact: true })
    ).toBeVisible()

    // Start new project is open because the finished project takes no Academy Free slot.
    await expect(
      studentPage
        .getByRole("main")
        .getByRole("link", { name: /Start new project/i })
    ).toBeVisible()

    // Team has no buttons that change anything.
    await studentPage.goto(`${project.path}/team`)
    await expect(
      studentPage.getByRole("heading", { name: "Team", exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByRole("button", { name: /Invite/i })
    ).toHaveCount(0)
    await expect(
      studentPage.getByRole("button", { name: /Ask for a replacement/i })
    ).toHaveCount(0)

    // Calendar has no Change button.
    await studentPage.goto(`${project.path}/calendar`)
    await expect(
      studentPage.getByRole("heading", { name: "Calendar", exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByRole("button", { name: "Change" })
    ).toHaveCount(0)

    // Limits has no Change button.
    await studentPage.goto(`${project.path}/limits`)
    await expect(
      studentPage.getByRole("heading", { name: "Limits", exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByRole("button", { name: "Change" })
    ).toHaveCount(0)

    // Project form has no Save button.
    await studentPage.goto(`${project.path}/form`)
    await expect(
      studentPage.getByRole("heading", { name: "Project form", exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByRole("button", { name: /Save/i })
    ).toHaveCount(0)

    // A screen opens read-only with no box to write a comment, and Export PDF / Export data work.
    await studentPage.goto(`${project.path}/tools/02G-CH-01`)
    await expect(
      studentPage.getByRole("heading", { name: /Title Sheet/i })
    ).toBeVisible({ timeout: 30_000 })
    await expect(studentPage.getByLabel("Add a comment")).toHaveCount(0)
    await expect(
      studentPage.getByRole("link", { name: "Export PDF" })
    ).toBeVisible()
    await expect(
      studentPage.getByRole("link", { name: "Export data" })
    ).toBeVisible()

    // Thesis page still opens with Export PDF and no mention of closing fee.
    await studentPage.goto(`${project.path}/thesis`)
    await expect(
      studentPage.getByRole("heading", { name: "Thesis", exact: true })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      studentPage.getByRole("button", { name: "Export PDF" })
    ).toBeVisible()
    await expect(studentPage.locator("main")).not.toContainText(/closing fee/i)
  } finally {
    await studentContext.close()
  }
})
