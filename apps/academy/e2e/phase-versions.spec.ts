import {
  approveFirstPhase,
  askToChange,
  joinProject,
  makeApprovedPhase,
  makePerson,
  makeStaff,
  makeSubmittedParts,
  reopenFirstPhase,
  setPartDocument,
  sidewaysScroll,
  signIn,
  type Person,
} from "./support/data"
import { expect, test, type Browser, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const REASON = "The mill needs 180 kg/hr."

const WHY = "The target was right as it was."

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1, exact: true })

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

const phaseOf = (project: { path: string }) => `${project.path}/phases/02A`

const versionOf = (project: { path: string }, number: number) =>
  `${phaseOf(project)}/versions/${number}`

const unit = (page: Page) => page.getByLabel("Unit, row 1", { exact: true })

async function openAs(browser: Browser, person: Person) {
  const context = await browser.newContext()
  const page = await context.newPage()

  await signIn(page, person.email)

  return page
}

// The first phase open for a change that replaces version 1.
async function makeReopenedPhase() {
  const made = await makeApprovedPhase()

  await askToChange(made.project, made.leader, REASON)
  await reopenFirstPhase(made)

  return made
}

test("a change that cannot pass ends by putting the version back, with the keyboard alone", async ({
  page,
  browser,
}) => {
  // It takes a phase through a whole change, which is slow while other tests run.
  test.slow()

  const { project, leader, supervisor } = await makeReopenedPhase()
  const theirs = await openAs(browser, leader)

  const setUnit = async (value: string) => {
    await theirs.goto(`${project.path}/tools/02A-P1.6`)
    await unit(theirs).fill(value)
    await expect(theirs.getByText("✓ Saved")).toBeVisible()
    await theirs.goto(phaseOf(project))
  }

  const spec = row(theirs, "Screens", "P1.6 Master Design Spec")
  const changed = "Master design specification"

  await theirs.goto(phaseOf(project))
  await expect(
    theirs.getByRole("columnheader", { name: "Changed since version 1" })
  ).toBeVisible()
  await expect(spec.getByRole("cell").last()).toContainText("-")

  await setUnit("")
  await expect(spec.getByRole("cell").last()).toContainText(changed)
  await expect(row(theirs, "Checks", "G-1.3")).toContainText(
    "Incomplete: DS-001."
  )
  await expect(button(theirs, "Put version 1 back")).toHaveCount(0)

  // Typed back by hand, it is no change.
  await setUnit("kg/hr")
  await expect(spec.getByRole("cell").last()).not.toContainText(changed)
  await setUnit("")

  await signIn(page, supervisor.email)
  await page.goto(phaseOf(project))
  await button(page, "Put version 1 back").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText("Put version 1 back?")

  const send = dialog(page).getByRole("button", { name: "Put version 1 back" })
  const reason = dialog(page).getByLabel("Reason, sent to the team")

  await send.press("Enter")
  await expect(dialog(page)).toContainText("Say why, so the team knows.")
  await expect(reason).toHaveAttribute("aria-invalid", "true")
  await expect(reason).toBeFocused()
  await page.keyboard.type(WHY)
  await expect(dialog(page)).not.toContainText("Say why, so the team knows.")
  await page.keyboard.press("Tab")
  await expect(send).toBeFocused()
  await page.keyboard.press("Enter")

  await expect(dialog(page)).toHaveCount(0)
  await state(page, "Approved")
  await expect(page.getByRole("main").locator("#phase-state")).toBeFocused()
  await expect(button(page, "Put version 1 back")).toHaveCount(0)
  await expect(
    page.getByRole("columnheader", { name: /^Changed since/ })
  ).toHaveCount(0)
  await expect(row(page, "Changes", REASON)).toContainText("Version 1 put back")
  await expect(row(page, "Changes", REASON)).toContainText(WHY)
  await expect(
    page.getByRole("table", { name: "Earlier versions" })
  ).toHaveCount(0)

  await theirs.goto(`${project.path}/tools/02A-P1.6`)
  await expect(unit(theirs)).toHaveValue("kg/hr")
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await expect(theirs.getByText("P1 is back to version 1")).toBeVisible()
  await expect(theirs.getByText(WHY)).toBeVisible()
  await theirs.context().close()
})

test("every screen saved again with the same answers shows no change", async ({
  page,
}) => {
  // It takes a phase through a whole change, which is slow while other tests run.
  test.slow()

  const { project, leader } = await makeReopenedPhase()

  await signIn(page, leader.email)

  for (const [toolId, label] of [
    ["02A-P1.1", "Primary Objective *"],
    ["02A-P1.2", "Outputs, row 9"],
    ["02A-P1.3", "Rationale / Source Need, row 1"],
    ["02A-P1.4", "Rationale / Source Need, row 1"],
    ["02A-P1.5", "Reg / Env Domain, row 1"],
    ["02A-P1.6", "Target Value, row 1"],
    ["02A-P2.1", "Key Output, row 1"],
    ["02A-P2.2", "Est. Student Hrs, row 1"],
  ] as const) {
    await page.goto(`${project.path}/tools/${toolId}`)

    const answer = page.getByLabel(label, { exact: true })
    const before = await answer.inputValue()

    await answer.fill("7")
    await answer.fill(before)
    await expect(page.getByText("✓ Saved")).toBeVisible()
  }

  await page.goto(phaseOf(project))

  const screens = page.getByRole("table", { name: "Screens" })

  await expect(screens.getByRole("row")).toHaveCount(9)

  for (const name of await screens.getByRole("row").all()) {
    if ((await name.getByRole("columnheader").count()) === 0) {
      await expect(name.getByRole("cell").last()).toHaveText(
        "Changed since version 1-"
      )
    }
  }
})

test("an observer opens an earlier version and its screens, with nothing to press", async ({
  page,
  browser,
}) => {
  // It opens many pages, which is slow while other tests run.
  test.slow()

  const { project, leader } = await makeReopenedPhase()
  const observer = await makePerson("Kofi Asante")

  await joinProject(project.id, leader, observer, "observer")

  const theirs = await openAs(browser, leader)

  await theirs.goto(`${project.path}/tools/02A-P1.1`)
  await theirs
    .getByLabel("Primary Objective *", { exact: true })
    .fill("Deliver >=180 kg/hr.")
  await expect(theirs.getByText("✓ Saved")).toBeVisible()
  await theirs.context().close()

  await signIn(page, observer.email)
  await page.goto(phaseOf(project))
  await expect(row(page, "Screens", "P1.1")).toContainText("Primary Objective")
  await page.getByRole("link", { name: "Open version 1" }).click()
  await expect(
    heading(page, "P1 Brief and specifications, version 1")
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)
  await expect(row(page, "Checks", "G-1.6")).toContainText("32 of 32")
  await expect(row(page, "Sign-off", "Approved")).toHaveCount(4)
  // The menu has this phase open, not the one that opened last.
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("link", { name: /Design Brief$/ })
  ).toBeVisible()

  await page
    .getByRole("table", { name: "Screens" })
    .getByRole("link", { name: "P1.1 Design Brief" })
    .click()
  await expect(
    page.getByText(/^Version 1, approved \d+ \w+ \d{4}$/)
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.locator("main")).toContainText(">=150 kg/hr")
  await expect(page.locator("main")).not.toContainText(">=180 kg/hr")
  await expect(page.getByText("Comments")).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("textbox", { disabled: false })
  ).toHaveCount(0)

  // The IDs and what they were picked from are those of then.
  await page.goto(`${project.path}/tools/02A-P1.6?version=1`)
  await expect(page.getByText("DS-001").first()).toBeVisible()
  // No comments on its rows either.
  await expect(page.getByRole("button", { name: /^Comments on/ })).toHaveCount(
    0
  )
  await expect(page.getByText("DS-021", { exact: true })).toBeVisible()
  await expect(page.getByTitle(/^LP-003: System shall/)).toBeVisible()
  await expect(page.getByText("is not one of the options")).toHaveCount(0)
  await page.getByRole("link", { name: "Back to version 1" }).click()
  await expect(
    heading(page, "P1 Brief and specifications, version 1")
  ).toBeVisible()
  await page
    .locator("main")
    .getByRole("link", { name: "P1 Brief and specifications", exact: true })
    .click()
  await state(page, "Open for a change")
})

test("a file taken away during the change still opens, only for someone on the project", async ({
  page,
  browser,
}) => {
  const made = await makeSubmittedParts()
  const { project, leader } = made
  const link = "https://files.example/visit.pdf"

  const recordId = await setPartDocument(project.id, link)

  await approveFirstPhase(made, "02E")
  await askToChange(project, leader, REASON, {
    workbook: "02E",
    screen: "02E-P6.1",
  })
  await reopenFirstPhase(made, "02E")
  await setPartDocument(project.id, "")

  const get = async (from: Page, reference: string) => {
    const answer = await from.request.get(
      `/api/files/${recordId}?ref=${encodeURIComponent(reference)}`,
      { maxRedirects: 0 }
    )

    return [answer.status(), answer.headers().location]
  }

  await signIn(page, leader.email)
  expect(await get(page, link)).toEqual([307, link])
  expect((await get(page, "https://files.example/other.pdf"))[0]).toBe(404)

  const stranger = await openAs(browser, await makePerson("Yaw Frimpong"))

  expect((await get(stranger, link))[0]).toBe(404)
  await stranger.context().close()
})

test("a number that is not listed, and anyone not on the project, get Page not found", async ({
  page,
  browser,
}) => {
  const { project, leader } = await makeReopenedPhase()
  const ama = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(ama.email)

  const context = await browser.newContext()
  const staff = await context.newPage()

  await signIn(staff, ama.email, "Supervisors to confirm")

  await signIn(page, leader.email)

  for (const path of [
    versionOf(project, 2),
    versionOf(project, 9),
    `${project.path}/tools/02A-P1.1?version=2`,
    `${project.path}/tools/02A-P1.1?version=1&version=1`,
  ]) {
    await page.goto(path)
    await expect(heading(page, "Page not found")).toBeVisible()
  }

  for (const path of [
    versionOf(project, 1),
    `${project.path}/tools/02A-P1.1?version=1`,
  ]) {
    await staff.goto(path)
    await expect(heading(staff, "Page not found")).toBeVisible()
  }

  await staff.context().close()
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  const { project, supervisor } = await makeReopenedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, supervisor.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [
      phaseOf(project),
      versionOf(project, 1),
      `${project.path}/tools/02A-P1.6?version=1`,
    ]) {
      await page.goto(path)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  // Each row is a card: its cells are under each other.
  await page.goto(phaseOf(project))

  const earlier = row(page, "Earlier versions", "Open version 1")
  const approved = (await earlier.getByText(/, by /).boundingBox())!
  const open = (await earlier.getByRole("link").boundingBox())!

  expect(open.y).toBeGreaterThan(approved.y + approved.height)
})
