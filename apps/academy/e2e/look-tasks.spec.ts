import { MASTER_SPEC } from "@/lib/tool-id"

import {
  approveFirstPhase,
  makeCompletePhase,
  makeReadyProject,
  makeSubmittedPhase,
  signIn,
  writeOnRow,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// What a student and a supervisor come for, each from signing in to done.

const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const next = (page: Page) => page.getByRole("region", { name: "What is next" })

const openProject = (page: Page, project: { title: string }) =>
  page
    .getByRole("list", { name: "Your projects" })
    .getByRole("link", { name: new RegExp(project.title) })
    .click()

for (const viewport of sizes) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test("a student sees what is next, opens it, and reads what is missing before it can be approved", async ({
      page,
    }) => {
      const { project, leader } = await makeReadyProject()

      await signIn(page, leader.email)
      await openProject(page, project)
      await expect(next(page)).toContainText("P1 Brief and specifications")
      await expect(next(page)).toContainText(
        "Open. Waits for the team to submit it for review"
      )
      await expect(next(page)).toContainText("0 of 7")
      // In view without a scroll, and one click from its page.
      await expect(next(page).getByRole("link")).toBeInViewport({ ratio: 1 })
      await next(page).getByRole("link").click()
      await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
        timeout: 30_000,
      })

      const missing = page
        .getByRole("table", { name: "Screens" })
        .getByRole("row")
        .filter({ hasText: "Design Brief" })

      await expect(missing).toBeVisible()
      await expect(missing).not.toContainText("Nothing")
      await missing.getByRole("link").first().click()
      await expect(page).toHaveURL(/\/tools\/02A-P1\.1/)
    })

    test("a student sees why a phase is not open, and who must act", async ({
      page,
    }) => {
      const { project, leader, supervisor } = await makeSubmittedPhase()

      await signIn(page, leader.email)
      await openProject(page, project)

      const second = page
        .getByRole("table", { name: "Phases" })
        .getByRole("row")
        .filter({ hasText: "P2 Concepts" })

      await expect(second).toContainText("Not open yet")
      await expect(second).toContainText("Opens when P1 is approved")
      await expect(next(page)).toContainText(
        `In review. Waits for ${supervisor.name} to approve it or send it back`
      )
    })

    test("a student finds the comment that waits for them, and answers it", async ({
      page,
    }) => {
      const { project, leader, supervisor } = await makeCompletePhase()

      await writeOnRow(
        project,
        supervisor,
        MASTER_SPEC,
        "specifications",
        "DS-014",
        `@${leader.name} will this fit through a workshop door?`
      )

      await signIn(page, leader.email)
      await expect(
        page.getByRole("list", { name: "Your projects" }).getByRole("link")
      ).toContainText("1 waiting for you")
      await openProject(page, project)
      await next(page)
        .getByRole("link", { name: /will this fit through a workshop door/ })
        .click()

      const comments = page.getByRole("dialog")

      await expect(comments).toContainText("workshop door", { timeout: 30_000 })
      await comments.getByRole("button", { name: /^Reply to/ }).click()
      await comments
        .getByRole("textbox", { name: /^Reply to/ })
        .fill("The hopper lifts off.")
      await comments.getByRole("button", { name: "Send reply" }).click()
      await expect(
        comments.getByText("The hopper lifts off.", { exact: true })
      ).toBeVisible()
    })

    test("a supervisor sees that a team waits, reads what passed, and approves", async ({
      page,
      browser,
    }) => {
      const { project, leader, supervisor } = await makeSubmittedPhase()

      await signIn(page, supervisor.email)

      const waits = page.getByRole("region", { name: "Phases to review" })

      await expect(waits).toContainText("1 waiting for your review")
      await waits.getByRole("link").click()
      await expect(heading(page, "Phases to review")).toBeVisible({
        timeout: 30_000,
      })
      await page.getByRole("link", { name: /^Review P1/ }).click()
      await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
        timeout: 30_000,
      })
      await expect(
        page
          .getByRole("table", { name: "Checks" })
          .getByRole("row")
          .filter({ hasText: "Passed" })
      ).toHaveCount(6)
      await page.getByRole("button", { name: "Approve", exact: true }).click()
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Approve" })
        .click()
      await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
      await expect(
        page
          .getByRole("table", { name: "Decided" })
          .getByRole("row")
          .filter({ hasText: project.title })
      ).toContainText("Approved")

      // The team's rings follow: the first full, the next partly filled.
      const context = await browser.newContext({ viewport })
      const theirs = await context.newPage()

      await signIn(theirs, leader.email)
      await openProject(theirs, project)
      await expect(next(theirs)).toContainText("1 of 7")
      await expect(next(theirs)).toContainText("P2 Concepts")
      await context.close()
    })

    test("a supervisor sends a phase back from the project, and the student reads why", async ({
      page,
      browser,
    }) => {
      const { project, leader, supervisor } = await makeSubmittedPhase()

      await signIn(page, supervisor.email)
      await openProject(page, project)
      await next(page)
        .getByRole("link", { name: /ready for review/ })
        .click()
      await page.getByRole("button", { name: "Send back", exact: true }).click()

      const asks = page.getByRole("dialog")

      await asks
        .getByLabel("What needs changing?")
        .fill("Compare a second motor.")
      await asks.getByRole("button", { name: "Send back" }).click()
      await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

      const context = await browser.newContext({ viewport })
      const theirs = await context.newPage()

      await signIn(theirs, leader.email)
      await openProject(theirs, project)
      await expect(next(theirs)).toContainText("Compare a second motor.")

      // And first on the phase's own page.
      await theirs.goto(`${project.path}/phases/02A`)
      await expect(
        theirs
          .getByRole("region", { name: "What is missing" })
          .getByText("Compare a second motor.")
      ).toBeInViewport()
      await context.close()
    })
  })
}

test("a phase that waits is on the supervisor's pages, and not on the student's", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeSubmittedPhase()
  const ready = /ready for review/

  await signIn(page, supervisor.email)
  await expect(
    page.getByRole("region", { name: "Phases to review" })
  ).toBeVisible()
  await page.goto(project.path)
  await expect(next(page).getByRole("link", { name: ready })).toBeVisible()
  // Said once, by the row that opens it.
  await expect(next(page).getByRole("link")).toHaveCount(1)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await expect(
    theirs.getByRole("region", { name: "Phases to review" })
  ).toHaveCount(0)
  await theirs.goto(project.path)
  await expect(next(theirs)).toBeVisible()
  await expect(next(theirs).getByRole("link", { name: ready })).toHaveCount(0)

  // Approved, it waits for nobody, also on a page that is opened again.
  await approveFirstPhase({ project, supervisor })
  await page.goto(project.path)
  await expect(next(page)).toContainText("P2 Concepts")
  await expect(next(page).getByRole("link", { name: ready })).toHaveCount(0)
  await context.close()
})
