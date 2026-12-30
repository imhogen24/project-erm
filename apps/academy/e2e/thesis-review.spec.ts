import {
  asPerson,
  makeReadyProject,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { saved } from "./support/frame"
import { expect, test, type Browser, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"
import { handOverChapter } from "@/server/thesis/review-chapter"
import { logFeedback } from "@/server/thesis/feedback"

const WRITTEN = { sections: [{ heading: "Summary", text: "It works." }] }

type Made = Awaited<ReturnType<typeof makeReadyProject>>

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const review = (page: Page) =>
  page.getByRole("region", { name: "Review", exact: true })

const inDialog = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true })

const point = (page: Page, code: string) =>
  page
    .getByRole("table", { name: "Defence feedback" })
    .getByRole("row")
    .filter({ hasText: code })

const text = (page: Page) =>
  page.getByRole("group", { name: "Section 1", exact: true }).getByLabel("Text")

const chapterOf = ({ project }: Made) => `${project.path}/tools/02G-CH-02`

const handOver = ({ project, leader }: Made) =>
  withDatabase((database) =>
    handOverChapter({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, toolId: "02G-CH-02" },
    })
  )

const log = ({ project, supervisor }: Made) =>
  withDatabase((database) =>
    logFeedback({
      ctx: asPerson(database, supervisor),
      input: {
        projectId: project.id,
        comment: "Verify the cost.",
        saidBy: "panel",
        chapters: ["02G-CH-07"],
        owners: ["CA"],
        targetDate: "",
      },
    })
  )

async function other(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage()

  await signIn(page, email)

  return page
}

test("a chapter is handed over with what was just typed, and an edit takes it back", async ({
  page,
}) => {
  test.slow()

  const made = await makeThesis({ "CH-02": WRITTEN })

  await signIn(page, made.leader.email)
  await page.goto(chapterOf(made))
  await expect(review(page)).toContainText("Drafting")

  // Off while the text is missing, and on again once it is there.
  await text(page).fill("")
  await expect(button(page, "Ready for review")).toBeDisabled()
  await text(page).fill("Nearly there.")
  await expect(button(page, "Ready for review")).toBeEnabled()

  await text(page).fill("The last word.")
  await button(page, "Ready for review").click()
  await expect(dialog(page)).toContainText("Hand over CH-02 for review?")
  await inDialog(page, "Ready for review").click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(review(page)).toContainText("Waiting for the supervisor")
  await expect(page.locator("#chapter-review")).toBeFocused()
  await expect(button(page, "Ready for review")).toHaveCount(0)
  expect(
    JSON.stringify((await recordOf(made.project.id, "02G-CH-02"))?.payload)
  ).toContain("The last word.")

  await text(page).fill("One more word.")
  await expect(review(page)).toContainText("Drafting")
  await expect(review(page)).not.toContainText("Waiting for the supervisor")
})

test("the supervisor finds it in the queue, asks for revisions, and the text stays for the team", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeThesis({ "CH-02": WRITTEN })

  await handOver(made)
  await signIn(page, made.supervisor.email)
  await page.goto("/reviews")
  await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()

  const waiting = page
    .getByRole("table", { name: "Thesis" })
    .getByRole("row")
    .nth(1)

  await expect(waiting).toContainText("CH-02")
  await expect(
    waiting.locator(".look-state").filter({ has: page.locator(".look-ring") })
  ).toHaveText("Waiting for the supervisor")
  await page.getByRole("link", { name: /^Review the thesis of/ }).click()
  await page
    .getByRole("table", { name: "Chapters" })
    .getByRole("link", { name: "Abstract" })
    .click()

  // By the keyboard alone; what is missing is said, and goes once it is typed.
  await button(page, "Ask for revisions").press("Enter")
  await inDialog(page, "Ask for revisions").press("Enter")
  await expect(dialog(page)).toContainText("Say what needs changing.")

  const what = dialog(page).getByLabel("What needs changing?")

  await expect(what).toBeFocused()
  await expect(what).toHaveAttribute("aria-invalid", "true")
  await page.keyboard.type("Name the numbers.")
  await expect(dialog(page)).not.toContainText("Say what needs changing.")
  await inDialog(page, "Ask for revisions").press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(review(page)).toContainText("Revisions needed")
  await expect(review(page)).toContainText("Name the numbers.")
  await expect(page.locator("#chapter-review")).toBeFocused()

  const team = await other(browser, made.leader.email)

  await team.goto(chapterOf(made))
  await expect(review(team)).toContainText("Name the numbers.")
  await text(team).fill("42 kg an hour.")
  await expect(saved(team)).toBeVisible()
  await expect(review(team)).toContainText("Name the numbers.")
  await button(team, "Ready for review").click()
  await inDialog(team, "Ready for review").click()
  await expect(review(team)).toContainText("Waiting for the supervisor")

  // The supervisor's page is of before the edit.
  await page.reload()
  await text(team).fill("43 kg an hour.")
  await expect(review(team)).toContainText("Revisions needed")
  await button(page, "Approve").click()
  await inDialog(page, "Approve").click()
  await expect(dialog(page)).toContainText(
    "The team changed this chapter. Read it again first."
  )
  await page.keyboard.press("Escape")
  await expect(review(page)).toContainText("Revisions needed")
})

test("an approved chapter that is edited says so, until the word is back", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeThesis({ "CH-02": WRITTEN })

  await handOver(made)
  await signIn(page, made.supervisor.email)
  await page.goto(chapterOf(made))
  await button(page, "Approve").click()
  await inDialog(page, "Approve").click()
  await expect(review(page)).toContainText("Approved")
  await expect(button(page, "Approve")).toHaveCount(0)
  await expect(button(page, "Ask for revisions")).toBeVisible()

  const team = await other(browser, made.leader.email)

  await team.goto(chapterOf(made))
  await expect(button(team, "Ask for revisions")).toHaveCount(0)
  await text(team).fill("It fails.")
  await expect(review(team)).toContainText("Changed since approved")
  await text(team).fill("It works.")
  await expect(review(team)).toContainText("Ready")
  await expect(review(team)).not.toContainText("Changed since approved")
})

test("feedback is logged, answered, asked again and closed", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeThesis()
  const thesis = `${made.project.path}/thesis`

  await signIn(page, made.supervisor.email)
  await page.goto(thesis)
  await expect(page.getByText("No feedback yet")).toBeVisible()
  await button(page, "Log feedback").click()
  await inDialog(page, "Log feedback").click()

  for (const message of [
    "Write what was said.",
    "Pick at least one chapter.",
    "Pick at least one owner.",
  ]) {
    await expect(dialog(page).getByText(message)).toBeVisible()
  }

  // Each goes as soon as it is right.
  await dialog(page).getByLabel("Comment").fill("Verify the cost.")
  await expect(dialog(page).getByText("Write what was said.")).toHaveCount(0)
  await dialog(page)
    .getByRole("checkbox", { name: /^CH-07/ })
    .click()
  await expect(dialog(page).getByText("Pick at least one ch")).toHaveCount(0)
  await dialog(page).getByRole("checkbox", { name: /^CA/ }).click()
  await expect(dialog(page).getByText("Pick at least one ow")).toHaveCount(0)
  await dialog(page).getByLabel("Said by").click()
  await page.getByRole("option", { name: "Defence panel" }).click()
  await inDialog(page, "Log feedback").click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(point(page, "FB-01")).toContainText("Defence panel")
  await expect(button(page, "Log feedback")).toBeFocused()

  const team = await other(browser, made.leader.email)

  const answer = async (said: string) => {
    await team.goto(thesis)
    await button(team, "Answer").click()
    await inDialog(team, "Answer").click()
    await expect(dialog(team)).toContainText("Say what you changed.")
    await dialog(team).getByLabel("What did you change?").fill(said)
    await inDialog(team, "Answer").click()
    await expect(dialog(team)).toHaveCount(0)
    await expect(point(team, "FB-01")).toContainText("Answered")
    await expect(team.locator("#defence-feedback")).toBeFocused()
  }

  await answer("Added the table.")
  await page.reload()
  await button(page, "Ask again").click()
  await dialog(page)
    .getByLabel("What should the team look at?")
    .fill("Which table?")
  await inDialog(page, "Ask again").click()
  await expect(point(page, "FB-01")).toContainText("Asked again")
  await expect(point(page, "FB-01")).toContainText("Added the table.")
  await expect(button(page, "Close")).toBeFocused()

  // The answer and the status are read together with the buttons, without a scroll.
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await button(page, "Close").scrollIntoViewIfNeeded()

    for (const name of ["Comment", "Resolution", "Status", "Decision"]) {
      await expect(
        point(page, "FB-01")
          .getByRole("cell")
          .filter({ hasText: new RegExp(`^${name}`) })
      ).toBeInViewport({ ratio: 1 })
    }
  }

  await answer("Table 2.4.")
  await page.reload()
  await button(page, "Close").click()
  await expect(dialog(page)).toContainText("Close FB-01?")
  await inDialog(page, "Close FB-01").click()
  await expect(point(page, "FB-01")).toContainText("Closed")
  await expect(page.locator("#defence-feedback")).toBeFocused()
})

test("the last phase shows both checks, and on a phone nothing scrolls sideways", async ({
  page,
}) => {
  test.slow()

  const made = await makeThesis({ "CH-02": WRITTEN })

  await handOver(made)
  await log(made)
  await signIn(page, made.leader.email)
  await page.goto(`${made.project.path}/phases/02G`)

  const checks = page.getByRole("table", { name: "Checks" })

  await expect(checks).toContainText("0 / 10 approved")
  await expect(checks).toContainText("Still open: FB-01.")
  await expect(button(page, "Submit for review")).toBeDisabled()
  await checks.getByRole("link", { name: "Thesis" }).first().click()
  await expect(page).toHaveURL(/\/thesis$/)

  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [`${made.project.path}/thesis`, chapterOf(made)]) {
      await page.goto(path)
      await expect(
        page.getByText("Waiting for the supervisor").first()
      ).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }

    // The widest chip stays in its box.
    const box = (await review(page).boundingBox())!

    const chip = (await review(page)
      .getByText("Waiting for the supervisor")
      .boundingBox())!

    expect(chip.x + chip.width).toBeLessThanOrEqual(box.x + box.width)
  }

  // Also with the text twice as large, where the chip and Open canvas have less room.
  await expect(button(page, "Open canvas")).toBeVisible()
  await page.addStyleTag({ content: "html { font-size: 200% !important }" })
  expect(await sidewaysScroll(page)).toBe(0)
})

test("on a phone each chapter's ID stays on one line in Log feedback", async ({
  page,
}) => {
  const made = await makeThesis()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, made.supervisor.email)
  await page.goto(`${made.project.path}/thesis`)
  await button(page, "Log feedback").click()

  const chapters = dialog(page).getByRole("group", { name: "Linked chapters" })

  // The box is as high as the name beside it, so the lines of the text are counted.
  const linesOf = (id: string) =>
    chapters.getByText(id, { exact: true }).evaluate((name) => {
      const text = document.createRange()

      text.selectNodeContents(name)

      return text.getClientRects().length
    })

  for (const id of ["CH-01", "CH-03", "CH-04", "CH-06", "CH-07", "CH-08"]) {
    expect(await linesOf(id)).toBe(1)
  }
})
