import {
  approveFirstPhase,
  askToChange,
  joinProject,
  makeApprovedPhase,
  makePerson,
  reopenFirstPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const REASON = "The workshop can only bend sheets up to 1,000 mm."

const HELD = "P1 is open for a change. It must be approved again first."

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const row = (page: Page, table: string, text: string | RegExp) =>
  page
    .getByRole("table", { name: table, exact: true })
    .getByRole("row")
    .filter({ hasText: text })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const state = (page: Page, name: string) =>
  expect(page.getByRole("main").locator("#phase-state")).toHaveText(name)

const phaseOf = (project: { path: string }, workbook = "02A") =>
  `${project.path}/phases/${workbook}`

test("a student asks for a change with the keyboard alone, and withdraws it", async ({
  page,
}) => {
  const { project, leader } = await makeApprovedPhase()

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await state(page, "Approved")

  await button(page, "Request a change").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText(
    "Change P1 Brief and specifications?"
  )
  await dialog(page)
    .getByRole("button", { name: "Send request" })
    .press("Enter")
  await expect(dialog(page)).toContainText("Say what needs to change, and why.")
  await expect(dialog(page)).toContainText("Pick at least one screen.")

  // Closed and opened again, the form starts afresh.
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, "Request a change")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).not.toContainText("Pick at least one screen.")

  await dialog(page).getByLabel("What needs to change, and why?").focus()
  await page.keyboard.type(REASON)

  // Past the five screens before it, to Master Design Spec.
  for (let tabs = 0; tabs < 6; tabs++) {
    await page.keyboard.press("Tab")
  }

  await page.keyboard.press("Space")

  // Past the two after it, to the IDs.
  for (let tabs = 0; tabs < 3; tabs++) {
    await page.keyboard.press("Tab")
  }

  await page.keyboard.type("DS-014")
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toHaveCount(0)

  const requested = box(page, "Change requested")

  await expect(requested).toContainText(REASON)
  await expect(requested).toContainText("P1.6 Master Design Spec")
  await expect(requested).toContainText("DS-014")
  await expect(page.locator("#change-requested")).toBeFocused()
  await expect(button(page, "Request a change")).toHaveCount(0)
  await expect(button(page, "Approve")).toHaveCount(0)
  await expect(row(page, "Changes", REASON)).toContainText("Waiting")
  await state(page, "Approved")

  await button(page, "Withdraw request").focus()
  await page.keyboard.press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Withdraw request" })
    .press("Enter")
  await expect(requested).toHaveCount(0)
  await expect(page.getByRole("main").locator("#phase-state")).toBeFocused()
  await expect(row(page, "Changes", REASON)).toContainText("Withdrawn")
  await expect(button(page, "Request a change")).toBeVisible()
})

test("the supervisor rejects a request from the queue, and the team reads why", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeApprovedPhase()

  await askToChange(project, leader, REASON)
  await signIn(page, supervisor.email)
  await page.goto("/reviews")
  await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: /^Phases to review 1/ })
  ).toBeVisible()
  await expect(row(page, "Change requests", project.title)).toContainText(
    REASON
  )
  await page.getByRole("link", { name: /^Review the change to P1/ }).click()
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
    timeout: 30_000,
  })
  await expect(button(page, "Withdraw request")).toHaveCount(0)

  await button(page, "Reject").click()
  await dialog(page).getByRole("button", { name: "Reject" }).click()
  await expect(dialog(page)).toContainText("Say why, so the team knows.")
  await dialog(page)
    .getByLabel("Reason, sent to the team")
    .fill("Weld two sheets.")
  await dialog(page).getByRole("button", { name: "Reject" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(page.getByText("No change requests")).toBeVisible()
  await expect(page.getByText("0 waiting", { exact: true })).toBeVisible()
  await expect(row(page, "Decided", "Change rejected")).toHaveCount(1)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await expect(theirs.getByText("Weld two sheets.")).toBeVisible()
  await theirs
    .getByText(`The change to P1 of ${project.title} was rejected`)
    .click()
  await state(theirs, "Approved")
  await expect(row(theirs, "Changes", REASON)).toContainText("Weld two sheets.")
  await context.close()
})

test("an approved request opens the phase, and approved again it is Version 2", async ({
  page,
  browser,
}) => {
  // Two people sign and tick a whole phase.
  test.slow()

  const made = await makeApprovedPhase()
  const { project, leader, analyst, supervisor } = made

  await askToChange(project, leader, REASON)
  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Approve").click()
  await expect(dialog(page)).toContainText(
    "Reopen P1 Brief and specifications?"
  )
  await dialog(page).getByRole("button", { name: "Approve" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(row(page, "Decided", "Change approved")).toHaveCount(1)

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(project.path)
  await expect(
    row(theirs, "Phases", "P1 Brief and specifications")
  ).toContainText("Open for a change")
  await theirs.goto(phaseOf(project, "02B"))
  await expect(theirs.getByText(HELD)).toBeVisible()
  await theirs.goto(phaseOf(project))
  await state(theirs, "Open for a change")
  await expect(
    theirs.getByRole("radio", {
      name: "Not checked",
      exact: true,
      checked: true,
    })
  ).toHaveCount(4)
  await expect(row(theirs, "Sign-off", "Approved")).toHaveCount(0)

  await theirs.goto(`${project.path}/tools/02A-P1.6`)
  await expect(
    theirs.getByRole("main").getByText("Open for a change")
  ).toBeVisible()
  await expect(theirs.getByText(REASON)).toBeVisible()
  await theirs.getByLabel("Target Value, row 14", { exact: true }).fill("1000")
  await expect(theirs.getByText("✓ Saved")).toBeVisible()

  await theirs.goto(phaseOf(project))
  await expect(row(theirs, "Checks", "Passed")).toHaveCount(6)

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    const release = row(theirs, "Release list", id)

    await release.getByRole("radio", { name: "Checked", exact: true }).click()
    await expect(
      release.getByRole("radio", {
        name: "Checked",
        exact: true,
        checked: true,
      })
    ).toBeVisible()
  }

  for (const role of ["Project Lead", "Design Lead"]) {
    await button(theirs, `Sign as ${role}`).click()
    await dialog(theirs)
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(dialog(theirs)).toHaveCount(0)
  }

  const other = await browser.newContext()
  const second = await other.newPage()

  await signIn(second, analyst.email)
  await second.goto(phaseOf(project))
  await button(second, "Sign as Analysis & Simulation Engineer").click()
  await dialog(second)
    .getByRole("button", { name: "Sign", exact: true })
    .click()
  await button(second, "Submit for review").click()
  await state(second, "In review")
  await other.close()

  await approveFirstPhase(made)
  await theirs.goto(phaseOf(project))
  await state(theirs, "ApprovedVersion 2")
  await expect(row(theirs, "Changes", REASON)).toContainText(
    "Version 2 approved"
  )
  await theirs.goto(project.path)
  await expect(
    row(theirs, "Phases", "P1 Brief and specifications")
  ).toContainText("Version 2")
  await context.close()
})

test("whoever decides second can read why it did not count", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeApprovedPhase()

  await askToChange(project, leader, REASON)
  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Approve").click()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(phaseOf(project))
  await button(theirs, "Withdraw request").click()
  await theirs
    .getByRole("alertdialog")
    .getByRole("button", { name: "Withdraw request" })
    .click()
  await expect(box(theirs, "Change requested")).toHaveCount(0)

  await dialog(page).getByRole("button", { name: "Approve" }).click()
  await expect(dialog(page)).toContainText("This request was withdrawn.")
  await page.keyboard.press("Escape")
  await expect(box(page, "Change requested")).toHaveCount(0)
  await state(page, "Approved")
  await context.close()
})

test("after a lost connection, closing the dialog shows what was saved", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeApprovedPhase()

  await askToChange(project, leader, REASON)
  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Reject").click()
  await dialog(page)
    .getByLabel("Reason, sent to the team")
    .fill("Buy two sets.")

  // The server saves it, and its answer never arrives.
  await page.route(`**${phaseOf(project)}`, async (route) => {
    if (route.request().method() === "POST") {
      await route.fetch()
      await route.abort()
    } else {
      await route.fallback()
    }
  })
  await dialog(page).getByRole("button", { name: "Reject" }).click()
  await expect(dialog(page)).toContainText("It was not saved. Try again.")
  await page.keyboard.press("Escape")
  await expect(box(page, "Change requested")).toHaveCount(0)
  await expect(row(page, "Changes", REASON)).toContainText("Buy two sets.")
  await expect(button(page, "Reject")).toHaveCount(0)
})

test("a very long word in the reason leaves the queue's other columns in view", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeApprovedPhase()

  await askToChange(project, leader, `${REASON} ${"Bearing".repeat(20)}`)
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page, supervisor.email)
  await page.goto("/reviews")

  const waiting = row(page, "Change requests", project.title)
  const reason = (await waiting.getByText(REASON).boundingBox())!
  const asked = waiting.getByText(leader.name)
  const review = (await waiting.getByRole("link").boundingBox())!

  await expect(asked).toBeVisible()

  const askedAt = (await asked.boundingBox())!

  expect(askedAt.x).toBeGreaterThan(reason.x + reason.width)
  expect(askedAt.x + askedAt.width).toBeLessThan(review.x)
  // Its table does not scroll sideways.
  expect(
    await page
      .getByRole("table", { name: "Change requests" })
      .evaluate(({ parentElement: scroller }) =>
        scroller ? scroller.scrollWidth - scroller.clientWidth : -1
      )
  ).toBe(0)
})

test("an observer reads the request with no button", async ({ page }) => {
  const { project, leader } = await makeApprovedPhase()
  const observer = await makePerson("Kofi Asante")

  await joinProject(project.id, leader, observer, "observer")
  await askToChange(project, leader, REASON)
  await signIn(page, observer.email)
  await page.goto(phaseOf(project))
  await expect(box(page, "Change requested")).toContainText(REASON)
  await expect(row(page, "Changes", REASON)).toContainText("Waiting")
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  const made = await makeApprovedPhase()
  const { project, leader, supervisor } = made

  // One long word, which must break.
  await askToChange(project, leader, `${"Bearing".repeat(30)} ${REASON}`)
  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  const check = async (paths: string[]) => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })

      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        expect(await sidewaysScroll(page)).toBe(0)
      }
    }
  }

  await check([phaseOf(project), "/reviews"])

  // Each row is a card: its cells are under each other.
  const waiting = row(page, "Change requests", project.title)
  const name = (await waiting.getByText(project.title).boundingBox())!
  const gate = (await waiting.getByText("AG-1").boundingBox())!

  expect(gate.y).toBeGreaterThan(name.y + name.height)

  await reopenFirstPhase(made)
  await check([
    phaseOf(project),
    phaseOf(project, "02B"),
    project.path,
    `${project.path}/tools/02A-P1.6`,
  ])
})
