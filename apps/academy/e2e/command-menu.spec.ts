import {
  askToChange,
  fillSignIn,
  joinAs,
  makeApprovedPhase,
  makeContact,
  makeGroup,
  makePerson,
  makeProject,
  makeReadyProject,
  makeWorkspace,
  newEmail,
  PASSWORD,
  recordOf,
  reopenFirstPhase,
  saveAs,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const DESIGN_BRIEF = "02A-P1.1"

const SPEC = "02A-P1.6"

const NOT_SAVED = "Your latest changes are not saved yet. Leave anyway?"

const menu = (page: Page) => page.getByRole("dialog", { name: "Search" })

const box = (page: Page) => menu(page).getByRole("combobox")

const row = (page: Page, name: string | RegExp) =>
  menu(page).getByRole("option", { name })

const marked = (page: Page) =>
  menu(page).locator('[role="option"][aria-selected="true"]')

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const opener = (page: Page) =>
  sidebar(page).getByRole("button", { name: "Search", exact: true })

const objective = (page: Page) =>
  page.getByLabel("Primary Objective", { exact: false }).first()

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

async function openMenu(page: Page) {
  await page.keyboard.press("Control+k")
  await expect(box(page)).toBeFocused()
}

const isRead = (page: Page) =>
  expect(menu(page).getByText("Loading minutes and downloads…")).toHaveCount(0)

async function onBrief(page: Page) {
  const made = await makeReadyProject()

  await signIn(page, made.leader.email)
  await page.goto(`${made.project.path}/tools/${DESIGN_BRIEF}`)

  return made
}

test("the keys open and close it, and the focus goes back to the field", async ({
  page,
}) => {
  await onBrief(page)

  const field = objective(page)

  await field.click()

  for (const keys of ["Control+k", "Meta+k", "Control+K"]) {
    await page.keyboard.press(keys)
    await expect(box(page)).toBeFocused()
    await expect(box(page)).toHaveValue("")
    await page.keyboard.type("zzzz")
    await page.keyboard.press("Escape")
    await expect(menu(page)).toHaveCount(0)
    await expect(field).toBeFocused()
  }

  await openMenu(page)
  await page.keyboard.press("Control+k")
  await expect(menu(page)).toHaveCount(0)
  await expect(field).toBeFocused()

  await page.keyboard.press("Control+Shift+K")
  await page.keyboard.press("Control+Alt+k")
  await expect(menu(page)).toHaveCount(0)

  // Held down, the keys count once.
  await page.keyboard.down("Control")
  await page.keyboard.down("k")
  await page.keyboard.down("k")
  await page.keyboard.down("k")
  await page.keyboard.up("k")
  await page.keyboard.up("Control")
  await expect(menu(page)).toBeVisible()
  await isRead(page)
  await page.mouse.click(5, 5)
  await expect(menu(page)).toHaveCount(0)
  await expect(field).toBeFocused()
})

test("a screen opens by its number, and what was typed before is saved", async ({
  page,
}) => {
  const { project } = await onBrief(page)

  await objective(page).fill("Peel 150 kg/hr.")
  await openMenu(page)
  await page.keyboard.type("P16")
  await expect(row(page, /^P1\.6 Master Design Spec/)).toHaveCount(1)
  await box(page).fill("p1.6")
  await expect(marked(page)).toHaveText(/^P1\.6 Master Design Spec/)
  await expect(box(page)).toHaveAttribute(
    "aria-activedescendant",
    (await marked(page).getAttribute("id"))!
  )
  await page.keyboard.press("Enter")
  await expect(heading(page, "P1.6 Master Design Spec")).toBeVisible({
    timeout: 30_000,
  })
  expect(
    (await recordOf(project.id, DESIGN_BRIEF))?.payload.primaryObjective
  ).toBe("Peel 150 kg/hr.")

  await page.goBack()
  await expect(objective(page)).toHaveValue("Peel 150 kg/hr.")
})

test("with the connection cut a jump asks, and Stay keeps the text and the focus", async ({
  page,
  context,
}) => {
  await onBrief(page)

  const address = page.url()

  await context.setOffline(true)
  await objective(page).fill("Peel 150 kg/hr.")
  await openMenu(page)
  await expect(
    menu(page).getByText(
      "Minutes and downloads could not be loaded. Close the menu and open it again."
    )
  ).toBeVisible()
  await page.keyboard.type("p1.6")
  await page.keyboard.press("Enter")

  const question = page.getByRole("alertdialog", { name: NOT_SAVED })

  await question.getByRole("button", { name: "Stay" }).click()
  await expect(question).toHaveCount(0)
  await expect(objective(page)).toHaveValue("Peel 150 kg/hr.")
  await expect(objective(page)).toBeFocused()
  expect(page.url()).toBe(address)
  await context.setOffline(false)
})

test("a standard opens in the panel over the page, and Back leads to the list", async ({
  page,
}) => {
  await onBrief(page)

  const address = page.url()
  const panel = page.getByRole("dialog", { name: "Standards and methods" })

  const back = panel.getByRole("button", { name: "All standards and methods" })

  await openMenu(page)
  await page.keyboard.type("iso12100")
  await expect(menu(page).getByRole("option")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(
    panel.getByRole("heading", { name: /^ISO 12100/, level: 2 })
  ).toBeVisible()
  await expect(menu(page)).toHaveCount(0)
  await expect(back).toBeFocused()
  expect(page.url()).toBe(address)
  await back.click()
  await expect(panel.getByRole("listitem")).toHaveCount(31)
})

test("minutes open over the page, and an observer is never sent a draft", async ({
  page,
  browser,
}) => {
  const { project, leader } = await onBrief(page)
  const draft = await makeMinutes(project.id, leader, { title: "Bearing Talk" })

  await makeMinutes(project.id, leader, {
    title: "Bearing Review",
    isFinal: true,
  })

  const panel = page.getByRole("dialog", { name: "Meeting minutes" })

  await openMenu(page)
  await page.keyboard.type("bearing talk")
  await expect(row(page, /^Bearing Talk, Draft/)).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(panel.getByRole("button", { name: "All minutes" })).toBeFocused()
  await expect(panel.getByText("Bearing Talk").first()).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${DESIGN_BRIEF}\\?minutes=${draft}`))

  // The panel can hold text that is not saved yet.
  await page.keyboard.press("Control+k")
  await expect(menu(page)).toHaveCount(0)
  await expect(panel).toBeVisible()

  const observer = await makePerson("Yaa Asantewaa", { persona: "lecturer" })

  await joinAs(project.id, observer.id, "Observer")

  const context = await browser.newContext()
  const other = await context.newPage()
  const sent: string[] = []

  await other.goto("/sign-in")
  await fillSignIn(other, observer.email, PASSWORD)
  await expect(opener(other)).toBeVisible({ timeout: 30_000 })
  await other.goto(project.path)
  // Read on its way: the browser at times forgets the body of an answer that was streamed.
  await other.route("**/*", async (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback()
    }

    const response = await route.fetch()
    const body = await response.text()

    sent.push(body)

    return route.fulfill({ response, body })
  })
  await openMenu(other)
  await other.keyboard.type("bearing")
  await expect(row(other, /^Bearing Review, Finalized/)).toHaveCount(1)
  await expect(row(other, /Bearing Talk/)).toHaveCount(0)

  const answers = sent.join("\n")

  expect(answers).toContain("Bearing Review")
  expect(answers).not.toContain("Bearing Talk")
  expect(answers).not.toContain(draft)
  await context.close()
})

test("a download is the one of the page, and Open meeting minutes opens the panel", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await saveAs(leader, project.id, DESIGN_BRIEF, {
    primaryObjective: "Peel 150 kg/hr.",
  })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${DESIGN_BRIEF}`)

  const record = await recordOf(project.id, DESIGN_BRIEF)

  for (const [search, name, file] of [
    ["pdf p1.1", "Export PDF", "pdf"],
    ["excel p1.1", "Export Excel", "xlsx"],
    ["json p1.1", "Export data", "data"],
  ] as const) {
    await openMenu(page)
    await isRead(page)
    await page.keyboard.type(search)
    await expect(marked(page)).toContainText(name)

    const started = page.waitForEvent("download")

    await page.keyboard.press("Enter")

    const download = await started

    expect(new URL(download.url()).pathname).toBe(
      `/api/records/${record!.id}/${file}`
    )
    expect(await download.failure()).toBeNull()
  }

  await openMenu(page)
  await page.keyboard.type("open meeting")
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("dialog", { name: "Meeting minutes" })
  ).toBeVisible()
})

test("a screen of a phase that has not opened is greyed and cannot be picked", async ({
  page,
}) => {
  await onBrief(page)

  const address = page.url()

  await openMenu(page)
  await isRead(page)
  await page.keyboard.type("p4.1 morph")

  const shut = row(page, /Not open yet$/)

  await expect(shut).toHaveAttribute("aria-disabled", "true")
  await expect(marked(page)).toHaveCount(0)
  await page.keyboard.press("Enter")
  await shut.click({ force: true })
  await expect(menu(page)).toBeVisible()
  expect(page.url()).toBe(address)

  await box(page).fill("zzzz")
  await expect(menu(page).getByRole("status")).toHaveText(
    "Nothing fits. Try other words."
  )
})

test("while the dialog of a cell or the canvas is open the keys do nothing", async ({
  page,
}) => {
  const { project } = await onBrief(page)

  await page.goto(`${project.path}/tools/${SPEC}`)

  const cell = page.getByRole("textbox", { name: /row 1$/ }).first()

  await cell.click()

  const typing = page.getByRole("dialog").getByRole("textbox")

  await typing.fill("Peel at 150 kg/hr")
  await page.keyboard.press("Control+k")
  await expect(menu(page)).toHaveCount(0)
  await expect(typing).toHaveValue("Peel at 150 kg/hr")
  await expect(typing).toBeFocused()
  await page.keyboard.press("Escape")

  // The keyboard is back in the very cell.
  await expect(cell).toBeFocused()
  await openMenu(page)
  await page.keyboard.press("Escape")
  await expect(cell).toBeFocused()
})

test("on an earlier version the rows of the screen download that version", async ({
  page,
}) => {
  const made = await makeApprovedPhase()
  const { project, leader } = made

  await askToChange(project, leader, "The motor changed.")
  await reopenFirstPhase(made)

  const screen = `${project.path}/tools/${SPEC}`

  await signIn(page, leader.email)
  await page.goto(`${screen}?version=1`)

  const record = await recordOf(project.id, SPEC)

  await openMenu(page)
  await isRead(page)

  const started = page.waitForEvent("download")

  await expect(marked(page)).toHaveText(
    "Export PDFP1.6 Master Design Spec, version 1"
  )
  await page.keyboard.press("Enter")

  const { pathname, search } = new URL((await started).url())

  expect(`${pathname}${search}`).toBe(
    `/api/records/${record!.id}/pdf?version=1`
  )

  // The screen as it is now is another page than its version, and once it is open,
  // picking it only closes the menu.
  for (let time = 0; time < 2; time += 1) {
    await openMenu(page)
    await page.keyboard.type("p1.6")
    await row(page, /^P1\.6 Master Design Spec/).click()
    await expect(menu(page)).toHaveCount(0)
    await expect(page).toHaveURL(screen, { timeout: 30_000 })
  }
})

test("while the drawing canvas is open the keys are its own", async ({
  page,
}) => {
  // The canvas is slow to load.
  test.setTimeout(60_000)

  const { project, leader } = await makeApprovedPhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02B-P3a`)
  await page
    .getByRole("button", { name: /^Open canvas/ })
    .first()
    .click()

  const canvas = page.locator('[data-slot="dialog-content"]')

  await expect(canvas.locator("canvas").first()).toBeVisible({
    timeout: 30_000,
  })
  await page.keyboard.press("Control+k")
  await expect(menu(page)).toHaveCount(0)
  await expect(canvas).toHaveCount(1)
})

test("an open pick list closes under it, and its field has the focus after it", async ({
  page,
}) => {
  await onBrief(page)

  const field = page.getByRole("combobox").first()

  await field.click()
  await expect(page.getByRole("listbox")).toBeVisible()
  await openMenu(page)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(field).toBeFocused()
})

test("a pick list with a search box gives way to it too", async ({ page }) => {
  const person = await makePerson("Esi Mansah")
  const workspace = await makeWorkspace(person.id, "Solar Dryer Team")

  await signIn(page, person.email)
  await page.goto(`${workspace.path}/projects/new`)
  await page.getByRole("radio", { name: "University course" }).click()

  const field = page.getByRole("combobox", { name: "Department" })

  await field.click()
  // The cursor is in the search box of the list.
  await expect(field).not.toBeFocused()
  await expect(page.getByRole("listbox")).toBeVisible()
  await openMenu(page)
  // The list is still fading out for a moment, and would take the key.
  await expect(page.locator('[data-slot="popover-content"]')).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("listbox")).toHaveCount(0)
  await expect(field).toBeFocused()
})

test("the marked row is in view below screens that cannot be picked", async ({
  page,
}) => {
  await onBrief(page)
  await openMenu(page)
  await isRead(page)

  for (const [search, name] of [
    ["thesis", "P7 Thesis and closing"],
    ["concepts", "P2 Concepts"],
  ] as const) {
    await box(page).fill(search)
    await expect(marked(page)).toContainText(name)
    await expect(marked(page)).toBeInViewport({ ratio: 0.99 })
  }
})

test("opened again right after it closed, its search is empty", async ({
  page,
}) => {
  await onBrief(page)

  const field = objective(page)

  await field.click()
  await openMenu(page)
  await page.keyboard.type("zzz")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Control+k")
  await expect(box(page)).toBeFocused()
  await expect(box(page)).toHaveValue("")
  await page.keyboard.press("Escape")
  await expect(field).toBeFocused()
})

test("on a phone Menu then Search finds a screen by touch", async ({
  page,
}) => {
  await page.setViewportSize(PHONE)
  await onBrief(page)

  const phoneMenu = page.getByRole("dialog", { name: "Menu" })
  const menuButton = page.getByRole("button", { name: "Menu" })

  await menuButton.click()

  const search = phoneMenu.getByRole("button", { name: "Search", exact: true })

  await expect(phoneMenu.getByRole("button").first()).toHaveText(/^Search/)
  await expect(search.getByText("Ctrl K")).toBeHidden()
  await search.click()
  await expect(phoneMenu).toHaveCount(0)
  await expect(box(page)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(menuButton).toBeFocused()

  await menuButton.click()
  await search.click()
  await box(page).fill("spec")

  const found = row(page, /^P1\.6 Master Design Spec/)

  expect((await found.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(
    await box(page).evaluate((input) =>
      parseFloat(getComputedStyle(input).fontSize)
    )
  ).toBeGreaterThanOrEqual(16)
  expect(await sidewaysScroll(page)).toBe(0)
  expect(
    await menu(page).evaluate((dialog) => dialog.scrollWidth <= innerWidth)
  ).toBe(true)
  await found.click()
  await expect(heading(page, "P1.6 Master Design Spec")).toBeVisible({
    timeout: 30_000,
  })
})

test("a supervisor opens a project by its ID, and staff and a contact have their pages", async ({
  browser,
  page,
}) => {
  const { project, supervisor, staff } = await makeReadyProject()

  await page.goto("/sign-in")
  await fillSignIn(page, supervisor.email, PASSWORD)
  await expect(opener(page)).toBeVisible({ timeout: 30_000 })
  await page.goto("/reviews")
  await openMenu(page)
  await page.keyboard.type(project.title.slice(0, 12))
  await expect(marked(page)).toContainText(project.title)
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(project.path, { timeout: 30_000 })

  const contact = await makePerson("Prof. Akua Sarpong", {
    persona: "lecturer",
  })

  const group = await makeGroup(staff.id, {
    kind: "association",
    name: `Chapter ${newEmail().slice(0, 8)}`,
  })

  await makeContact(staff.id, group.id, {
    name: contact.name,
    email: contact.email,
    position: "association_admin",
  })

  for (const { email, pages } of [
    {
      email: staff.email,
      pages: ["Waiting list", "Teams", "Departments and associations"],
    },
    { email: contact.email, pages: ["Waiting list", "Teams"] },
  ]) {
    const context = await browser.newContext()
    const other = await context.newPage()

    await other.goto("/sign-in")
    await fillSignIn(other, email, PASSWORD)
    await expect(opener(other)).toBeVisible({ timeout: 30_000 })
    await openMenu(other)

    for (const name of pages) {
      await expect(row(other, name)).toHaveCount(1)
    }

    await expect(row(other, "Open meeting minutes")).toHaveCount(0)
    await context.close()
  }
})

test("another project of the person opens from inside one", async ({
  page,
}) => {
  const { project, leader } = await onBrief(page)
  const other = await makeProject(leader, { title: "Shea Butter Roaster" })

  await page.goto(project.path)
  await openMenu(page)
  await page.keyboard.type("roaster shea")
  await row(page, /^Shea Butter Roaster, IGA-/).click()
  await expect(page).toHaveURL(other.path, { timeout: 30_000 })
})

test("there is no menu on Sign in, Set up your account or the demo", async ({
  page,
}) => {
  const person = await makePerson("Yaw Frimpong", { setUp: false })

  async function hasNone() {
    await page.keyboard.press("Control+k")
    await expect(menu(page)).toHaveCount(0)
    await expect(
      page.getByRole("button", {
        name: "Search",
        exact: true,
        includeHidden: true,
      })
    ).toHaveCount(0)
  }

  await page.goto("/demo")
  await hasNone()
  await page.goto("/sign-in")
  await hasNone()
  await signIn(page, person.email, "Set up your account")
  await hasNone()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("Search is first in the menu, ruled off, with its keys", async ({
      page,
    }) => {
      const person = await makePerson("Esi Mansah")

      await makeWorkspace(person.id, "Solar Dryer Team")
      await signIn(page, person.email)
      await expect(opener(page)).toHaveText(/^Search(Ctrl K|⌘K)$/)
      await expect(opener(page)).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+K Meta+K"
      )
      await opener(page).click()
      await expect(box(page)).toBeFocused()
      await expect(row(page, "Open standards and methods")).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(opener(page)).toBeFocused()
    })
  })
}
