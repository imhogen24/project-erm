import {
  asPerson,
  makeSubmittedPhase,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeMinutes, TITLE } from "./support/final-minutes"
import { expect, test, type Page } from "./support/test"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const bell = (page: Page) =>
  page.locator('[data-testid="notification-bell"]:visible')

const bellItems = (page: Page) => page.getByTestId("notification-item")

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

test("supervisor and workspace owner manage the Approval setting on Limits, with bell notifications and mobile cards", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  // Supervisor starts on Limits: Approval shows Not required with Change.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/limits`)

  const approvalBox = box(page, "Approval")

  await expect(approvalBox).toContainText(
    "Finished review minutes before a phase is approved"
  )
  await expect(approvalBox).toContainText("Not required")
  await expect(approvalBox).toContainText(
    `Every project in ${project.workspace.name}`
  )

  // Open Change with keyboard, test required validation, then submit.
  const changeBtn = approvalBox.getByRole("button", { name: /Change/ })

  await changeBtn.focus()
  await page.keyboard.press("Enter")

  await expect(dialog(page)).toContainText("Require finished review minutes?")
  await expect(dialog(page)).toContainText(
    `This applies to every project in ${project.workspace.name}.`
  )

  await dialog(page).getByRole("button", { name: "Require" }).click()
  await expect(dialog(page)).toContainText("Say why, so the teams know.")

  await dialog(page)
    .getByLabel("Why, sent to the teams")
    .fill("Every review in this course needs written minutes.")
  await expect(dialog(page)).not.toContainText("Say why, so the teams know.")

  await dialog(page).getByRole("button", { name: "Require" }).click()
  await expect(dialog(page)).toHaveCount(0)

  await expect(approvalBox).toContainText("Required")
  await expect(approvalBox).toContainText(supervisor.name)

  // Check mobile 375px layout on Limits has no sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)
  await page.setViewportSize({ width: 1280, height: 800 })

  // Student who owns the workspace gets the bell notification, sees Required with no Change.
  const studentCtx = await browser.newContext()
  const studentPage = await studentCtx.newPage()

  await signIn(studentPage, leader.email)
  await bell(studentPage).click()

  const notice = bellItems(studentPage).filter({
    hasText: "Review minutes are now required before a phase is approved",
  })

  await expect(notice).toHaveCount(1)
  await notice.click()

  await expect(studentPage).toHaveURL(new RegExp(`${project.path}/limits$`))
  await expect(box(studentPage, "Approval")).toContainText("Required")
  await expect(
    box(studentPage, "Approval").getByRole("button", { name: /Change/ })
  ).toHaveCount(0)

  // Supervisor switches it off -> student gets bell and can now switch it back on.
  await approvalBox.getByRole("button", { name: /Change/ }).click()
  await expect(dialog(page)).toContainText("Stop requiring review minutes?")
  await dialog(page)
    .getByLabel("Why, sent to the teams")
    .fill("Relaxed for this cohort.")
  await dialog(page).getByRole("button", { name: "Stop requiring" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(approvalBox).toContainText("Not required")

  await studentPage.reload()
  await expect(box(studentPage, "Approval")).toContainText("Not required")
  await box(studentPage, "Approval").getByRole("button", { name: /Change/ }).click()
  await expect(dialog(studentPage)).toContainText(
    "Require finished review minutes?"
  )
  await dialog(studentPage)
    .getByLabel("Why, sent to the teams")
    .fill("We want written review minutes.")
  await dialog(studentPage).getByRole("button", { name: "Require" }).click()
  await expect(dialog(studentPage)).toHaveCount(0)
  await expect(box(studentPage, "Approval")).toContainText("Required")
  await expect(
    box(studentPage, "Approval").getByRole("button", { name: /Change/ })
  ).toHaveCount(0)

  await studentCtx.close()
})

test("Review minutes box blocks Approve while Missing, opens the panel from Found, and keeps the minutes after approval", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  await withDatabase(async (database) => {
    await changeReviewMinutesSetting({
      ctx: asPerson(database, supervisor),
      input: {
        projectId: project.id,
        required: true,
        reason: "Every review needs written minutes.",
      },
    })
  })

  await makeMinutes(project.id, leader, { isFinal: true })

  // Supervisor opens P1: Review minutes box shows Missing and ACT-01, Approve is off, Send back works.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/02A`)

  const reviewBox = box(page, "Review minutes")

  await expect(reviewBox).toContainText("Technical & Stage-Gate Review")
  await expect(reviewBox).toContainText(TITLE)
  await expect(reviewBox).toContainText("Missing")
  await expect(reviewBox).toContainText(
    `ACT-01 of ${TITLE} has high priority and is still open.`
  )

  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeDisabled()
  await expect(
    page.getByRole("button", { name: "Send back", exact: true })
  ).toBeEnabled()

  // Clicking Found opens the minutes panel over the phase page.
  await reviewBox.getByRole("link", { name: new RegExp(TITLE) }).click()
  await expect(panel(page)).toBeVisible()
  await expect(panel(page)).toContainText("ACT-01")
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)

  // Check mobile 375px layout has no sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)
  await page.setViewportSize({ width: 1280, height: 800 })

  // Student opens the minutes from the phase page and sets ACT-01 to Resolved.
  const studentCtx = await browser.newContext()
  const studentPage = await studentCtx.newPage()

  await signIn(studentPage, leader.email)
  await studentPage.goto(`${project.path}/phases/02A`)
  await box(studentPage, "Review minutes")
    .getByRole("link", { name: new RegExp(TITLE) })
    .click()
  await expect(panel(studentPage)).toBeVisible()

  const statusSelect = panel(studentPage).getByLabel("Status, row 1", {
    exact: true,
  })

  await statusSelect.click()
  await studentPage.getByRole("option", { name: "Resolved" }).click()
  await expect(statusSelect).toHaveText("Resolved")
  await expect(statusSelect).not.toHaveAttribute("aria-busy", "true")
  await panel(studentPage).getByRole("button", { name: "Close" }).click()
  await expect(panel(studentPage)).toHaveCount(0)
  await expect(box(studentPage, "Review minutes")).toContainText("Ready")
  await studentCtx.close()

  // Supervisor reloads P1: Ready, Approve is enabled, and approving keeps the minutes box.
  await page.reload()
  await expect(reviewBox).toContainText("Ready")
  await expect(reviewBox).not.toContainText("Missing")

  const approveBtn = page.getByRole("button", { name: "Approve", exact: true })

  await expect(approveBtn).toBeEnabled()
  await approveBtn.click()
  await dialog(page).getByRole("button", { name: "Approve" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })

  // Switch the setting off; the approved phase still shows which minutes it was based on.
  await page.goto(`${project.path}/limits`)
  await box(page, "Approval").getByRole("button", { name: /Change/ }).click()
  await dialog(page)
    .getByLabel("Why, sent to the teams")
    .fill("No longer needed for future phases.")
  await dialog(page).getByRole("button", { name: "Stop requiring" }).click()
  await expect(dialog(page)).toHaveCount(0)

  await page.goto(`${project.path}/phases/02A`)
  await expect(box(page, "Review minutes")).toContainText(TITLE)
  await expect(box(page, "Review minutes")).toContainText("Ready")
})

test("closing minutes opened from the Review minutes box gives the focus back to its link, and a long title stays in the table", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()
  const title = `https://example.com/${"gate-review".repeat(8)}`

  await withDatabase((database) =>
    changeReviewMinutesSetting({
      ctx: asPerson(database, supervisor),
      input: {
        projectId: project.id,
        required: true,
        reason: "Every review needs written minutes.",
      },
    })
  )
  await makeMinutes(project.id, leader, { isFinal: true, title })

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/02A`)

  const reviewBox = box(page, "Review minutes")
  const link = reviewBox.getByRole("link", { name: title })

  await expect(reviewBox).toContainText(`ACT-01 of ${title} has high priority`)
  expect(
    await reviewBox
      .getByRole("table")
      .evaluate(({ parentElement: scroller }) =>
        scroller ? scroller.scrollWidth - scroller.clientWidth : undefined
      )
  ).toBe(0)

  // By the keyboard, twice: the second time its minutes are loaded already.
  for (const close of ["Escape", "Close"]) {
    await link.focus()
    await page.keyboard.press("Enter")
    await expect(panel(page)).toContainText("ACT-01")

    if (close === "Escape") {
      await page.keyboard.press("Escape")
    } else {
      await panel(page).getByRole("button", { name: "Close" }).click()
    }

    await expect(panel(page)).toHaveCount(0)
    await expect(link).toBeFocused()
    await expect(link).toBeInViewport()
  }

  // Opened from the menu, it goes back there.
  const opener = page.locator("[data-minutes-button]:visible")

  await opener.click()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(opener).toBeFocused()
})
