import {
  joinProject,
  makeCompletePhase,
  makePerson,
  makeSignedPhase,
  makeSubmittedParts,
  makeSubmittedPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const box = (page: Page, name: string) => page.getByRole("region", { name })

const row = (page: Page, table: string, text: string | RegExp) =>
  page.getByRole("table", { name: table }).getByRole("row").filter({
    hasText: text,
  })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const state = (page: Page, name: string) =>
  expect(page.locator("#phase-state")).toHaveText(name)

const phaseOf = (project: { path: string }, workbook = "02A") =>
  `${project.path}/phases/${workbook}`

test("the team signs with the keyboard alone, submits, and the phase is in review", async ({
  page,
  browser,
}) => {
  const { project, leader, analyst } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: "Checks and sign-off" })
    .click()
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
    timeout: 30_000,
  })
  await state(page, "Open")
  await expect(row(page, "Screens", "Nothing")).toHaveCount(8)
  await expect(row(page, "Checks", "Passed")).toHaveCount(6)

  // Found and Needed are wide enough to read, and Result is in view beside them.
  const widthOf = async (column: string) =>
    (await page
      .getByRole("table", { name: "Checks" })
      .getByRole("columnheader", { name: column })
      .boundingBox())!.width

  await page.setViewportSize({ width: 1440, height: 900 })
  expect(await widthOf("Found")).toBeGreaterThan(190)
  expect(await widthOf("Needed")).toBeGreaterThan(190)
  await expect(
    page.getByRole("table", { name: "Checks" }).getByRole("columnheader", {
      name: "Result",
    })
  ).toBeInViewport({ ratio: 1 })
  await expect(button(page, "Submit for review")).toBeDisabled()

  await button(page, "Sign as Project Lead").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText("Sign as Project Lead?")
  await dialog(page).getByLabel("Comment").focus()
  await page.keyboard.type("Complete.")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(row(page, "Sign-off", "PL Project Lead")).toContainText(
    "Complete."
  )
  // The keyboard goes on to the next row to sign.
  await expect(button(page, "Sign as Design Lead")).toBeFocused()
  await page.keyboard.press("Enter")
  await dialog(page).getByRole("button", { name: "Sign", exact: true }).click()
  await expect(row(page, "Sign-off", "DE Design Lead")).toContainText(
    "Approved"
  )
  await expect(button(page, "Submit for review")).toBeDisabled()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, analyst.email)
  await theirs.goto(phaseOf(project))
  await button(theirs, "Sign as Analysis & Simulation Engineer").click()
  await dialog(theirs)
    .getByRole("button", { name: "Sign", exact: true })
    .click()
  await button(theirs, "Submit for review").click()
  await state(theirs, "In review")
  await expect(theirs.locator("#phase-state")).toBeFocused()
  await expect(button(theirs, "Submit for review")).toHaveCount(0)
  await context.close()
})

test("a release row set to No, or an edited screen, asks for the signature again", async ({
  page,
}) => {
  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await button(page, "Sign as Project Lead").click()
  await dialog(page).getByRole("button", { name: "Sign", exact: true }).click()
  await expect(row(page, "Sign-off", "PL Project Lead")).toContainText(
    "Approved"
  )

  const release = row(page, "Release list", "REL-01")

  await release.getByRole("radio", { name: "No" }).click()
  await expect(row(page, "Sign-off", "PL Project Lead")).toContainText(
    "Changed since signed"
  )
  await expect(button(page, "Sign again as Project Lead")).toBeDisabled()
  await release.getByRole("radio", { name: "Yes" }).click()
  await expect(button(page, "Sign again as Project Lead")).toBeEnabled()

  await button(page, "Sign again as Project Lead").click()
  await dialog(page).getByRole("button", { name: "Sign", exact: true }).click()
  await expect(row(page, "Sign-off", "PL Project Lead")).toContainText(
    "Approved"
  )

  await page.goto(`${project.path}/tools/02A-P1.6`)
  await page.getByLabel("Unit, row 1", { exact: true }).focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("TBD")
  await expect(
    page.getByLabel("Complete?, row 1", { exact: true })
  ).toHaveValue("TBD or gap")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.goto(phaseOf(project))
  await expect(row(page, "Checks", "G-1.3")).toContainText(
    "Incomplete: DS-001."
  )
  await expect(row(page, "Sign-off", "PL Project Lead")).toContainText(
    "Changed since signed"
  )
})

test("whoever submits or ticks second can read why it did not count", async ({
  page,
  browser,
}) => {
  const { project, leader, analyst } = await makeSignedPhase()
  const LATE = "This phase was already submitted."
  const context = await browser.newContext()
  const second = await context.newPage()

  await signIn(page, leader.email)
  await page.goto(phaseOf(project))
  await signIn(second, analyst.email)
  await second.goto(phaseOf(project))

  const third = await context.newPage()

  await third.goto(phaseOf(project))
  await expect(button(third, "Submit for review")).toBeEnabled()
  await expect(button(second, "Submit for review")).toBeEnabled()

  await button(page, "Submit for review").click()
  await state(page, "In review")
  await expect(page.getByText(LATE)).toHaveCount(0)

  await button(second, "Submit for review").click()
  await state(second, "In review")
  await expect(button(second, "Submit for review")).toHaveCount(0)

  const release = row(third, "Release list", "REL-01")

  await release.getByRole("radio", { name: "No" }).click()
  await state(third, "In review")
  await expect(release.getByRole("radio")).toHaveCount(0)

  // Still there well after the page was read again.
  await third.waitForTimeout(2000)
  await expect(second.getByText(LATE)).toBeVisible()
  await expect(release.getByText(LATE)).toBeVisible()
  await expect(release.getByText("Yes", { exact: true })).toBeVisible()
  await context.close()
})

test("the supervisor sends a phase back from the queue, and the team reads why", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeSubmittedPhase()

  await signIn(page, supervisor.email)
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: "Phases to review 1 phase to review" })
    .click()
  await expect(heading(page, "Phases to review")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByText("1 waiting", { exact: true })).toBeVisible()
  await expect(row(page, "Waiting for you", project.title)).toContainText(
    "Today"
  )
  await page.getByRole("link", { name: /^Review P1/ }).click()
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible({
    timeout: 30_000,
  })

  // Its screens open, with nothing to type in.
  await page.getByRole("link", { name: "P1.1 Design Brief" }).first().click()
  await expect(
    page.getByLabel("Problem Statement *", { exact: true })
  ).toBeDisabled({
    timeout: 30_000,
  })
  await page.goto(phaseOf(project))

  await button(page, "Send back").click()
  await dialog(page).getByRole("button", { name: "Send back" }).click()
  await expect(dialog(page)).toContainText("Say what needs changing.")
  await dialog(page)
    .getByLabel("What needs changing?")
    .fill("Compare a second motor.")
  await dialog(page).getByRole("button", { name: "Send back" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(row(page, "Decided", project.title)).toContainText("Sent back")
  await expect(page.getByText("Nothing to review")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await expect(theirs.getByText("P1 Sent back")).toBeVisible()
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await theirs.getByText(`P1 of ${project.title} was sent back`).click()
  await state(theirs, "Sent back")
  await expect(row(theirs, "Sign-off", "SUP Supervisor")).toContainText(
    "Revision Required"
  )
  await expect(box(theirs, "Earlier reviews")).toContainText(
    "Compare a second motor."
  )
  await expect(button(theirs, "Sign as Project Lead")).toBeEnabled()

  for (const screen of ["02A-P1.1", "02A-P1.6"]) {
    await theirs.goto(`${project.path}/tools/${screen}`)
    await expect(theirs.getByText("Sent back for changes")).toBeVisible()
    await expect(theirs.getByText("Compare a second motor.")).toBeVisible()
  }

  await context.close()
})

test("a changed limit stops an approval", async ({ page }) => {
  const { project, supervisor } = await makeSubmittedParts()

  const setCap = async (value: string) => {
    await page.goto(`${project.path}/limits`)
    await button(page, "Change budget cap").click()
    await dialog(page).getByLabel("Value (GHS)").fill("none")
    await dialog(page).getByRole("button", { name: "Save" }).click()
    await expect(dialog(page)).toContainText("Enter a number above 0.")
    await expect(dialog(page)).toContainText("Say why, so the team knows.")
    await dialog(page).getByLabel("Value (GHS)").fill(value)
    await dialog(page).getByLabel("Why").fill("A new quote")
    await dialog(page).getByRole("button", { name: "Save" }).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project, "02E"))
  await expect(button(page, "Approve")).toBeVisible()

  // A page from before the change still has the button.
  const old = await page.context().newPage()

  await old.goto(phaseOf(project, "02E"))
  await button(old, "Approve").click()
  await setCap("4000")
  // With its capital, as "Prototype budget cap" is another limit.
  await expect(row(page, "Limits of this project", /Budget cap/)).toContainText(
    "4,000"
  )
  await page.goto(phaseOf(project, "02E"))
  await expect(button(page, "Send back")).toBeVisible()
  await expect(button(page, "Approve")).toHaveCount(0)
  await dialog(old).getByRole("button", { name: "Approve" }).click()
  await expect(dialog(old)).toContainText(
    "This phase cannot be approved: G-5.2 The parts cost GHS 4,125, GHS 125 over the budget cap."
  )
  await old.close()

  await setCap("4200")
  await page.goto(phaseOf(project, "02E"))
  await button(page, "Approve").click()
  await dialog(page).getByRole("button", { name: "Approve" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(row(page, "Decided", project.title)).toContainText("Approved")
})

test("approving the first phase locks its screens and opens the next", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeSubmittedPhase()

  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Approve").click()
  await expect(dialog(page)).toContainText(
    "Approve P1 Brief and specifications?"
  )
  await dialog(page).getByRole("button", { name: "Approve" }).click()
  await expect(page).toHaveURL(/\/reviews$/, { timeout: 30_000 })
  await expect(row(page, "Decided", project.title)).toContainText("Approved")

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await expect(theirs.getByText("P2 Open")).toBeVisible()
  await theirs.goto(phaseOf(project))
  await state(theirs, "Approved")
  await expect(row(theirs, "Release list", "Issued")).toHaveCount(4)
  await expect(row(theirs, "Screens", "Locked")).toHaveCount(8)
  await theirs.goto(phaseOf(project, "02B"))
  await expect(row(theirs, "Screens", "P3a TrfP & Operators")).toContainText(
    "Not started"
  )
  await expect(button(theirs, "Submit for review")).toBeDisabled()
  await theirs.goto(`${project.path}/limits`)
  await expect(heading(theirs, "Limits")).toBeVisible()
  await expect(
    box(theirs, "Limits of this project").getByRole("button", {
      name: /^Change/,
    })
  ).toHaveCount(0)
  await context.close()
})

test("an observer reads the phase with no button, and staff find nothing", async ({
  page,
  browser,
}) => {
  const { project, leader, staff } = await makeCompletePhase()
  const observer = await makePerson("Kofi Asante")

  await joinProject(project.id, leader, observer, "observer")
  await signIn(page, observer.email)
  await page.goto(phaseOf(project))
  await expect(heading(page, "P1 Brief and specifications")).toBeVisible()
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)
  await expect(page.locator("main").getByRole("radio")).toHaveCount(0)
  await page.goto("/reviews")
  await expect(heading(page, "Page not found")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, staff.email, "Supervisors to confirm")

  for (const path of ["/reviews", phaseOf(project), `${project.path}/limits`]) {
    await theirs.goto(path)
    await expect(heading(theirs, "Page not found")).toBeVisible()
  }

  await context.close()
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  const { project, supervisor } = await makeSubmittedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [
      phaseOf(project),
      `${project.path}/limits`,
      "/reviews",
      project.path,
    ]) {
      await page.goto(path)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  // Each row is a card: its cells are under each other.
  await page.goto("/reviews")

  const waiting = row(page, "Waiting for you", project.title)
  const name = (await waiting.getByText(project.title).boundingBox())!
  const gate = (await waiting.getByText("AG-1").boundingBox())!

  expect(gate.y).toBeGreaterThan(name.y + name.height)
})
