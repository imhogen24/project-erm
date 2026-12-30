import {
  fillSignIn,
  makeApprovedPhase,
  makeContact,
  makeGroup,
  makePerson,
  makeReadyProject,
  makeStaff,
  makeWorkspace,
  newEmail,
  PASSWORD,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const NAME = "Standards and methods"

const DESIGN_BRIEF = "02A-P1.1"

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const opener = (page: Page) => sidebar(page).getByRole("button", { name: NAME })

const panel = (page: Page) => page.getByRole("dialog", { name: NAME })

const search = (page: Page) =>
  panel(page).getByRole("searchbox", { name: "Search standards and methods" })

const rows = (page: Page) =>
  panel(page).getByRole("listitem").getByRole("button")

const count = (page: Page) => panel(page).getByRole("status")

const backButton = (page: Page) =>
  panel(page).getByRole("button", { name: "All standards and methods" })

const show = (page: Page, name: string) =>
  panel(page).getByRole("radio", { name, exact: true })

async function start(page: Page) {
  const person = await makePerson("Esi Mansah")

  await makeWorkspace(person.id, "Solar Dryer Team")
  await signIn(page, person.email)

  return person
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("a student searches, reads an entry and closes, with the keyboard alone", async ({
      page,
    }) => {
      await start(page)

      await opener(page).focus()
      await page.keyboard.press("Enter")
      await expect(search(page)).toBeFocused()
      await expect(count(page)).toHaveText("31 entries")
      await expect(rows(page)).toHaveCount(31)
      await expect(panel(page).getByText("Placeholder")).toHaveCount(31)
      await expect(
        panel(page).getByRole("region", { name: "Standards" })
      ).toBeVisible()

      await page.keyboard.type("iso12100")
      await expect(count(page)).toHaveText("1 entry")
      await expect(rows(page)).toHaveCount(1)
      await expect(
        panel(page).getByRole("region", { name: "Methods" })
      ).toHaveCount(0)

      // Past Show, one stop, to the row.
      await page.keyboard.press("Tab")
      await expect(show(page, "All")).toBeFocused()
      await page.keyboard.press("Tab")
      await expect(rows(page)).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(backButton(page)).toBeFocused()
      await expect(
        panel(page).getByRole("heading", {
          name: "ISO 12100 Safety of machinery: risk assessment and risk reduction",
        })
      ).toBeVisible()
      await expect(
        panel(page).getByText("Standard", { exact: true })
      ).toBeVisible()
      await expect(
        panel(page).getByText("Guards on belts, pulleys and drums")
      ).toBeVisible()
      await expect(
        panel(page).getByText("The text for this entry is not written yet.")
      ).toBeVisible()

      await page.keyboard.press("Enter")
      await expect(rows(page)).toBeFocused()
      await expect(search(page)).toHaveValue("iso12100")

      // Escape closes, and does not empty the box first.
      await search(page).focus()
      await page.keyboard.press("Escape")
      await expect(panel(page)).toHaveCount(0)
      await expect(opener(page)).toBeFocused()
      await page.keyboard.press("Enter")
      await expect(search(page)).toHaveValue("iso12100")
      await expect(search(page)).toBeFocused()
    })
  })
}

test("nothing found can be cleared, and Show always keeps one choice", async ({
  page,
}) => {
  await start(page)
  await opener(page).click()

  await show(page, "Methods").click()
  await expect(count(page)).toHaveText("14 entries")
  await show(page, "Methods").click()
  await expect(show(page, "Methods")).toBeChecked()
  await expect(count(page)).toHaveText("14 entries")

  await search(page).fill("zzz")
  await expect(panel(page).getByText("Nothing fits this search")).toBeVisible()
  await expect(count(page)).toHaveText("0 entries")
  await panel(page).getByRole("button", { name: "Clear search" }).click()
  await expect(rows(page)).toHaveCount(31)
  await expect(show(page, "All")).toBeChecked()
  await expect(search(page)).toHaveValue("")
  await expect(search(page)).toBeFocused()
})

test("back to the list is where it was scrolled to, on the row that was opened", async ({
  page,
}) => {
  await start(page)
  await opener(page).click()

  const list = page.locator("[data-standards-list]")
  const row = rows(page).filter({ hasText: "Uncertainty budget" })
  const place = () => list.evaluate((element) => element.scrollTop)

  await row.scrollIntoViewIfNeeded()

  const before = await place()

  expect(before).toBeGreaterThan(0)
  await expect(search(page)).toBeInViewport()
  await row.click()
  await backButton(page).click()
  await expect(row).toBeFocused()
  expect(await place()).toBe(before)

  // The cross and a click beside the panel close it too.
  await panel(page).getByRole("button", { name: "Close" }).click()
  await expect(opener(page)).toBeFocused()
  await opener(page).click()
  await expect(search(page)).toBeFocused()
  expect(await place()).toBe(before)
  await page.mouse.click(20, 300)
  await expect(panel(page)).toHaveCount(0)
  await expect(opener(page)).toBeFocused()
})

test("what was typed in a sheet stays and is saved, and the page does not move", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)

  const field = page.getByLabel("Primary Objective", { exact: false }).first()
  const address = page.url()

  await field.fill("Peel 150 kg/hr.")

  await opener(page).click()
  await search(page).fill("guards")
  await expect(rows(page)).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(field).toHaveValue("Peel 150 kg/hr.")
  await expect(opener(page)).toBeFocused()
  expect(page.url()).toBe(address)
  await expect(page.getByText("✓ Saved")).toBeVisible()
  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.primaryObjective
  ).toBe("Peel 150 kg/hr.")

  // The first save brings the comments and a state in the header, which moves the
  // page a little by itself.
  await expect(page.getByLabel("Add a comment")).toBeVisible()

  // Somebody reads further down, in a window that is too low for the whole page.
  await page.setViewportSize({ width: 1280, height: 500 })

  const scrolled = 240

  await page.evaluate((to) => window.scrollTo(0, to), scrolled)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrolled)
  await opener(page).click()
  await search(page).fill("guards")
  await expect(rows(page)).toHaveCount(1)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
  await page.keyboard.press("Escape")
  await expect(opener(page)).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)
})

test("it is as it was left on another page, the browser's Back closes it, and a reload starts it again", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await opener(page).click()
  await search(page).fill("sipoc")
  await rows(page).click()
  await page.keyboard.press("Escape")

  await sidebar(page).getByRole("link", { name: "Team" }).click()
  await expect(page).toHaveURL(`${project.path}/team`)
  await expect(
    page.getByRole("heading", { name: "Team", level: 1 })
  ).toBeVisible()
  await opener(page).click()
  await expect(
    panel(page).getByRole("heading", { name: /^SIPOC Suppliers/ })
  ).toBeVisible()
  await expect(backButton(page)).toBeFocused()

  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
  await expect(page).toHaveURL(project.path)

  await page.reload()
  await opener(page).click()
  await expect(rows(page)).toHaveCount(31)
  await expect(search(page)).toHaveValue("")
})

test("a list's search that is still on its way does not close it", async ({
  page,
}) => {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await signIn(page, staff.email, "Supervisors to confirm or replace")
  await page.goto("/groups")

  // Opened well within the pause after the last key.
  await page
    .getByRole("searchbox", { name: "Search departments and associations" })
    .fill("knust")
  await opener(page).click()
  await expect(panel(page)).toBeVisible()
  await expect(page).toHaveURL(/\?q=knust$/)
  await expect(panel(page)).toBeVisible()
  await expect(search(page)).toBeFocused()

  // Another page still does.
  await page.goBack()
  await expect(panel(page)).toHaveCount(0)
})

test("the button stays in view under a long menu in a low window", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await page.setViewportSize({ width: 1440, height: 500 })
  await signIn(page, leader.email)
  await page.goto(project.path)
  await expect(opener(page)).toBeInViewport({ ratio: 1 })
  await sidebar(page)
    .getByRole("button", { name: "Thesis and closing" })
    .scrollIntoViewIfNeeded()
  await expect(opener(page)).toBeInViewport({ ratio: 1 })
})

test("on a phone Menu closes as the panel opens over the whole screen, and has the focus after it", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await start(page)

  const menuButton = page.getByRole("button", { name: "Menu" })
  const menu = page.getByRole("dialog", { name: "Menu" })

  await menuButton.click()
  await expect(menu.getByRole("button").last()).toHaveText(NAME)
  await menu.getByRole("button", { name: NAME }).click()
  await expect(menu).toHaveCount(0)
  await expect(search(page)).toBeFocused()
  await expect
    .poll(async () => (await panel(page).boundingBox())!)
    .toEqual({ x: 0, y: 0, ...PHONE })
  expect(await sidewaysScroll(page)).toBe(0)
  expect(
    await page
      .locator("[data-standards-list]")
      .evaluate((element) => element.scrollWidth - element.clientWidth)
  ).toBe(0)

  await page.keyboard.press("Escape")
  await expect(panel(page)).toHaveCount(0)
  await expect(menuButton).toBeFocused()

  // Menu still takes the focus back by itself when only it was open.
  await page.keyboard.press("Enter")
  await expect(menu).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(menuButton).toBeFocused()
})

test("a supervisor, a contact and IMHOGEN's staff have it", async ({
  browser,
}) => {
  const { supervisor, staff } = await makeReadyProject()

  const contact = await makePerson("Prof. Akua Sarpong", {
    persona: "lecturer",
  })

  const other = await makePerson("Kwaku Boateng")

  await makeWorkspace(other.id, "KNUST MechEng Capstone 2026")

  const group = await makeGroup(staff.id, {
    kind: "association",
    name: `Chapter ${newEmail().slice(0, 8)}`,
  })

  await makeContact(staff.id, group.id, {
    name: contact.name,
    email: contact.email,
    position: "association_admin",
  })

  for (const { email } of [supervisor, contact, staff]) {
    const context = await browser.newContext()
    const page = await context.newPage()

    await page.goto("/sign-in")
    await fillSignIn(page, email, PASSWORD)
    await opener(page).click({ timeout: 30_000 })
    await expect(rows(page)).toHaveCount(31)
    await context.close()
  }
})

test("it is not on Sign in or Set up your account", async ({ page }) => {
  const person = await makePerson("Yaw Frimpong", { setUp: false })

  const anywhere = page.getByRole("button", {
    name: NAME,
    includeHidden: true,
  })

  await page.goto("/sign-in")
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible()
  await expect(anywhere).toHaveCount(0)
  await signIn(page, person.email, "Set up your account")
  await expect(anywhere).toHaveCount(0)
})

test("a phase's title keeps its words whole on a narrow sheet, beside or over its buttons", async ({
  page,
}) => {
  const { project, leader } = await makeApprovedPhase()

  await signIn(page, leader.email)

  for (const width of [375, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${project.path}/phases/02A`)
    await expect(
      page.getByRole("button", { name: "Request a change" })
    ).toBeVisible()

    // Each word is on one line.
    const broken = await page
      .getByRole("heading", { level: 1 })
      .evaluate((heading) => {
        const text = heading.firstChild!
        const words = [...(text.textContent ?? "").matchAll(/\S+/g)]

        return words.flatMap(({ 0: word, index }) => {
          const range = document.createRange()

          range.setStart(text, index)
          range.setEnd(text, index + word.length)

          return range.getClientRects().length > 1 ? [word] : []
        })
      })

    expect(broken, `at ${width}px`).toEqual([])
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
