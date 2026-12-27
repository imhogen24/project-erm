import {
  fillSignIn,
  joinAs,
  makeCompletePhase,
  makePerson,
  makeStaff,
  PASSWORD,
  putPhaseIn,
  sidewaysScroll,
  signIn,
  type Person,
} from "./support/data"
import { expect, test, type Browser, type Page } from "./support/test"

const SPEC = "02A-P1.6"

const PHONE = { width: 375, height: 812 }

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

const opener = (page: Page) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Minutes", exact: true })

const cell = (page: Page, column: string, row: number) =>
  panel(page).getByLabel(`${column}, row ${row}`, { exact: true })

const saved = (page: Page) =>
  expect(panel(page).getByText("✓ Saved")).toBeVisible()

const box = (page: Page, name: string) =>
  panel(page).getByRole("region", { name, exact: true })

async function pageOf(browser: Browser, person: Person, path: string) {
  const page = await (await browser.newContext()).newPage()

  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)
  await expect(page).not.toHaveURL(/sign-in/, { timeout: 30_000 })
  await page.goto(path)

  return page
}

async function createBlank(page: Page) {
  await panel(page).getByRole("button", { name: "New minutes" }).click()

  const choice = page.getByRole("dialog", { name: "New minutes" })

  await choice.getByRole("radio", { name: "Blank page" }).click()
  await choice.getByRole("button", { name: "Create" }).click()
}

async function startNew(page: Page) {
  await opener(page).click()
  await createBlank(page)
  await expect(panel(page).getByLabel("Title")).toHaveValue("Blank page")
}

const repeatedIds = (page: Page) =>
  page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id)

    return ids.filter((id, index) => ids.indexOf(id) !== index)
  })

test("a student writes minutes over a sheet, which stays as it was, and finds them again", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${SPEC}`)

  const unit = page.locator("main").getByLabel("Unit, row 1", { exact: true })

  await unit.fill("tonnes")
  await startNew(page)
  await expect(page).toHaveURL(/\?minutes=[0-9a-f-]{36}$/)
  expect(await repeatedIds(page)).toEqual([])

  // A label of the panel leads to the panel's own field.
  await panel(page).getByText("Recording link", { exact: true }).click()
  await expect(panel(page).getByLabel("Recording link")).toBeFocused()

  await panel(page).getByLabel("Title").fill("Workshop session")
  await panel(page).getByLabel("Start", { exact: false }).first().fill("11:00")
  await panel(page).getByLabel("End", { exact: false }).first().fill("11:30")
  await cell(page, "Working Topic", 1).fill("Bearing")
  await cell(page, "Time (min)", 1).fill("15")
  await box(page, "Working notes *")
    .getByRole("button", { name: "Add row" })
    .click()
  await cell(page, "Working Topic", 2).fill("Bolts")
  await cell(page, "Time (min)", 2).fill("20")

  const tooLong = "The agenda takes 35 minutes, but the meeting lasts 30."

  await expect(panel(page).getByText(tooLong)).toBeVisible()
  await expect(box(page, "Working notes totals")).toContainText("35 min")
  await cell(page, "Time (min)", 2).fill("0")
  await expect(
    panel(page).getByText("Enter whole minutes, 1 or more.")
  ).toBeVisible()
  await expect(panel(page).getByText(tooLong)).toHaveCount(0)
  await cell(page, "Time (min)", 2).fill("15")
  await expect(panel(page).getByText("Enter whole minutes")).toHaveCount(0)
  await saved(page)

  // Closed at once after typing, it is saved first.
  await panel(page).getByLabel("Title").fill("Workshop session, bearings")
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(page).not.toHaveURL(/minutes=/)
  await expect(opener(page)).toBeFocused()
  await expect(unit).toHaveValue("tonnes")

  // The same minutes again on the same visit, and from the list after a reload.
  await opener(page).click()
  await expect(panel(page).getByLabel("Title")).toHaveValue(
    "Workshop session, bearings"
  )
  await page.reload()
  await expect(cell(page, "Working Topic", 2)).toHaveValue("Bolts")
  await panel(page).getByRole("button", { name: "All minutes" }).click()

  const row = panel(page).getByRole("button", { name: /^Workshop session/ })

  await expect(row).toBeFocused()
  await expect(row).toContainText("Draft")
  await expect(row).toContainText("0 open tasks")
})

test("a removed row takes its ID with it, and focus goes on", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await startNew(page)

  const notes = box(page, "Working notes *")
  const add = notes.getByRole("button", { name: "Add row" })

  await add.click()
  await add.click()

  for (const [index, topic] of ["One", "Two", "Three"].entries()) {
    await cell(page, "Working Topic", index + 1).fill(topic)
  }

  await saved(page)
  await notes.getByRole("button", { name: "Remove PAD-02" }).click()
  await page
    .getByRole("alertdialog", { name: "Remove PAD-02?" })
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(
    notes.getByRole("button", { name: "Remove PAD-03" })
  ).toBeFocused()
  await add.click()
  await expect(notes).toContainText("PAD-04")
  await expect(notes).not.toContainText("PAD-02")
  await expect(cell(page, "Working Topic", 2)).toHaveValue("Three")
  await saved(page)
})

test("a record is found by its ID or its words, and its name opens its screen", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await startNew(page)
  await box(page, "Decisions").getByRole("button", { name: "Add row" }).click()
  await cell(page, "Linked Record ID", 1).click()

  const search = page.getByRole("combobox", { name: "Search records" })
  const option = page.getByRole("option", { name: /^P1\.6 · DS-014/ })

  await search.fill("ds-014")
  await expect(option).toBeVisible()

  const words = (await option.getAttribute("aria-label"))!.split(", ").at(-1)!

  await search.fill(words)
  await option.click()
  await cell(page, "Decision", 1).fill("Lock it")

  // It is saved on the way.
  await panel(page).getByRole("link", { name: "P1.6 · DS-014" }).click()
  await expect(page).toHaveURL(new RegExp(`/tools/${SPEC}$`))
  await expect(panel(page)).toHaveCount(0)
  await expect(page.locator("main")).toContainText("P1.6 Master Design Spec")
  await opener(page).click()
  await expect(cell(page, "Decision", 1)).toHaveValue("Lock it")

  // From the very page it names, the panel closes too.
  await panel(page).getByRole("link", { name: "P1.6 · DS-014" }).click()
  await expect(panel(page)).toHaveCount(0)
})

test("the second save of two open copies is refused, and leaving asks", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, analyst } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await startNew(page)

  const address = page.url()
  const other = await pageOf(browser, analyst, address)

  await expect(panel(other).getByLabel("Title")).toHaveValue("Blank page")
  await panel(page).getByLabel("Title").fill("First")
  await saved(page)
  await panel(other).getByLabel("Title").fill("Second")

  const stale = panel(other).getByRole("alert").filter({
    hasText: "Someone else saved these minutes. Reload to see their changes.",
  })

  await expect(stale).toBeVisible()
  await other.keyboard.press("Escape")

  const question = other.getByRole("alertdialog", {
    name: "Your latest changes are not saved yet. Leave anyway?",
  })

  await question.getByRole("button", { name: "Stay" }).click()
  await expect(panel(other).getByLabel("Title")).toHaveValue("Second")
  await stale.getByRole("button", { name: "Reload" }).click()
  await expect(panel(other).getByLabel("Title")).toHaveValue("First")
  await panel(other).getByLabel("Title").fill("Third")
  await saved(other)
  await other.context().close()
})

test("the mentor writes in a draft and in no sheet, and staff find no page", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()
  const mentor = await makePerson("Ing. Kojo Antwi", { persona: "lecturer" })
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await joinAs(project.id, mentor.id, "Mentor")
  await putPhaseIn(project.id, "in_review")
  await signIn(page, mentor.email)
  await page.goto(`${project.path}/tools/${SPEC}`)
  await expect(
    page.locator("main").getByLabel("Unit, row 1", { exact: true })
  ).toBeDisabled()
  await startNew(page)
  await panel(page).getByLabel("Title").fill("With the mentor")
  await saved(page)

  const address = page.url()
  const outside = await pageOf(browser, staff, address)

  await expect(
    outside.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
  await expect(panel(outside)).toHaveCount(0)
  await outside.context().close()

  // Closed for good: it is read as text, and a wrong ID says so.
  await putPhaseIn(project.id, "approved")
  await page.goto(address.replace(/minutes=.*/, "minutes=nothing"))
  await expect(panel(page)).toContainText("These minutes are not there.")
  await panel(page).getByRole("button", { name: "All minutes" }).click()
  await expect(
    panel(page).getByRole("button", { name: /^With the mentor/ })
  ).toBeVisible()
  await expect(
    panel(page).getByRole("button", { name: "New minutes" })
  ).toHaveCount(0)

  const lead = await pageOf(browser, leader, address)

  // Only whoever started it and the lead delete it, after a question.
  await panel(lead).getByRole("button", { name: "Delete draft" }).click()

  const question = lead.getByRole("alertdialog", {
    name: "Delete these minutes?",
  })

  await question.getByRole("button", { name: "Keep them" }).click()
  await expect(
    panel(lead).getByRole("button", { name: "Delete draft" })
  ).toBeFocused()
  await panel(lead).getByRole("button", { name: "Delete draft" }).click()
  await question.getByRole("button", { name: "Delete draft" }).click()
  await expect(panel(lead)).toContainText("No minutes yet")
  await expect(panel(lead).getByLabel("Phase")).toBeFocused()
  await expect(lead).not.toHaveURL(/minutes=/)
  await lead.context().close()
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`on a phone in ${colorScheme}, the panel fills the screen and nothing scrolls sideways`, async ({
    browser,
  }) => {
    test.slow()

    const { project, leader } = await makeCompletePhase()

    const context = await browser.newContext({ viewport: PHONE, colorScheme })
    const page = await context.newPage()

    await signIn(page, leader.email)
    await page.goto(project.path)
    await page.getByRole("button", { name: "Menu", exact: true }).click()
    await page.getByRole("button", { name: "Minutes", exact: true }).click()
    await createBlank(page)
    await expect(panel(page).getByLabel("Title")).toBeVisible()
    await expect
      .poll(async () => (await panel(page).boundingBox())?.width)
      .toBe(PHONE.width)

    const attendance = box(page, "Attendance")

    // A guest, whose name is typed. The team's rows stay.
    await attendance.getByRole("button", { name: "Add row" }).click()
    await cell(page, "Name", 4).click()
    await page
      .getByRole("combobox", { name: "Search or type a name" })
      .fill("Nana Adjei")
    await page.getByRole("option", { name: "Use “Nana Adjei”" }).click()
    await expect(cell(page, "Name", 4)).toContainText("Nana Adjei")
    await expect(
      attendance.getByRole("button", { name: /^Remove/ })
    ).toHaveCount(1)
    await expect(box(page, "Attendance totals")).toContainText("0 of 4 present")
    await saved(page)

    const form = panel(page).getByRole("region", { name: "Blank page" })

    expect(
      await form.evaluate((each) => each.scrollWidth - each.clientWidth)
    ).toBe(0)
    expect(await sidewaysScroll(page)).toBe(0)
    await page.keyboard.press("Escape")
    await expect(
      page.getByRole("button", { name: "Menu", exact: true })
    ).toBeFocused()
    await context.close()
  })
}
