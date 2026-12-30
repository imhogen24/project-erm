import {
  confirmLink,
  fillSignIn,
  joinWorkspace,
  makePerson,
  makeWorkspace,
  newEmail,
  PASSWORD,
  setUpOf,
  sidewaysScroll,
} from "./support/data"
import { place } from "./support/frame"
import { expect, test, type Page } from "./support/test"

const KNUST = "KNUST — Kwame Nkrumah Univ. of Science & Tech"

const WORKSPACE = "KNUST MechEng Capstone 2026"

const WRONG_PHONE =
  "Enter the number with its country code, such as +233 24 123 4567."

const create = (page: Page) =>
  page.getByRole("button", { name: "Create workspace" })

const university = (page: Page) =>
  page.getByRole("combobox", { name: "University / Organization" })

const search = (page: Page) => page.getByPlaceholder("Search or type a name")

const student = (page: Page) =>
  page.getByRole("radio", { name: "Student / Design Team Member" })

const lecturer = (page: Page) =>
  page.getByRole("radio", { name: "Lecturer / Faculty Supervisor" })

async function onForm(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
}

// Signs in someone who has not set up their account.
async function open(page: Page) {
  const person = await makePerson("Yaw Frimpong", { setUp: false })

  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)
  await onForm(page)

  return person
}

async function fill(page: Page, workspace = WORKSPACE) {
  await page.getByLabel("Phone / WhatsApp").fill("+233 24 123 4567")
  await university(page).click()
  await page.getByRole("option", { name: KNUST }).click()
  await page.getByRole("combobox", { name: "Engineering Department" }).click()
  await page.getByRole("option", { name: "Mechanical" }).click()
  await page.getByLabel("Workspace Name").fill(workspace)
}

test("Yaw Frimpong gets the form, and every page brings them back", async ({
  page,
}) => {
  await page.goto("/sign-in")
  await fillSignIn(page, "analysis.eng@university.example", "password")
  await onForm(page)

  for (const path of ["/", "/nothing", "/w/any", "/sign-in"]) {
    await page.goto(path)
    await expect(page).toHaveURL("/welcome")
  }

  await expect(page.getByText(/plan|payment|voucher/i)).toHaveCount(0)
})

test("a signed-out person is sent to Sign in", async ({ page }) => {
  await page.goto("/welcome")
  await expect(page).toHaveURL(/\/sign-in$/)
})

test("Sign out is under the form", async ({ page }) => {
  await open(page)
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 30_000 })
})

test("Kwaku Boateng, already set up, never sees the form", async ({ page }) => {
  await page.goto("/sign-in")
  await fillSignIn(page, "student.lead@university.example", "password")
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  await page.goto("/welcome")
  await expect(page).toHaveURL(/\/w\//)
})

test("an empty form names every missing field and saves nothing", async ({
  page,
}) => {
  const { id } = await open(page)

  await expect(student(page)).toBeChecked()
  await create(page).click()

  for (const message of [
    WRONG_PHONE,
    "Choose your university, or type its name.",
    "Choose your department.",
    "Name your workspace.",
  ]) {
    await expect(page.getByText(message)).toBeVisible()
  }

  expect(await setUpOf(id)).toEqual({ profile: undefined, workspaces: [] })
})

test("the sheet's answers open the workspace, marked Free", async ({
  page,
}) => {
  const { id } = await open(page)

  await fill(page)
  await create(page).click()

  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  await expect(place(page).getByRole("link", { name: WORKSPACE })).toBeVisible()
  await expect(place(page)).toContainText("Free")
  expect(await setUpOf(id)).toEqual({
    profile: {
      persona: "student",
      phone: "+233241234567",
      university: KNUST,
      department: "Mechanical",
    },
    workspaces: [{ name: WORKSPACE, plan: "academy_free" }],
  })

  await page.goto("/welcome")
  await expect(page).toHaveURL(/\/w\//)
})

test("a phone with no country code and a long name are refused, and what was typed stays", async ({
  page,
}) => {
  const { id } = await open(page)
  const phone = page.getByLabel("Phone / WhatsApp")
  const name = page.getByLabel("Workspace Name")

  await fill(page, "a".repeat(81))
  await phone.fill("024 123 4567")
  await lecturer(page).click()
  // Pressing the chosen answer again keeps it.
  await lecturer(page).click()
  await create(page).click()

  await expect(page.getByText(WRONG_PHONE)).toBeVisible()
  await expect(page.getByText("Use at most 80 characters.")).toBeVisible()
  await expect(phone).toHaveValue("024 123 4567")
  await expect(name).toHaveValue("a".repeat(81))
  await expect(lecturer(page)).toBeChecked()
  await expect(university(page)).toContainText("Kwame Nkrumah")
  expect((await setUpOf(id)).workspaces).toEqual([])

  await phone.fill("00233 24 123 4567")
  await name.fill("a".repeat(80))
  await create(page).click()
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  expect((await setUpOf(id)).profile).toMatchObject({
    persona: "lecturer",
    phone: "+233241234567",
  })
})

test("the university list is searched, and a name that is not listed is kept", async ({
  page,
}) => {
  await open(page)

  await university(page).click()
  await search(page).fill("kwame")
  await expect(page.getByRole("option")).toHaveText([
    /Kwame Nkrumah/,
    "Use “kwame”",
  ])

  // Letters that fit an option are dropped on leaving.
  await page.keyboard.press("Tab")
  await expect(search(page)).toBeHidden()
  await expect(university(page)).toHaveText("Choose")

  await university(page).click()
  await search(page).fill("Test  Institute")
  await page.getByRole("option", { name: "Use “Test Institute”" }).click()
  await expect(university(page)).toHaveText("Test Institute")

  // Typed and left, without picking it.
  await university(page).click()
  await search(page).fill("Another Institute")
  await page.getByLabel("Workspace Name").click()
  await expect(university(page)).toHaveText("Another Institute")

  // Escape leaves it as it was.
  await university(page).click()
  await search(page).fill("Not this one")
  await page.keyboard.press("Escape")
  await expect(search(page)).toBeHidden()
  await expect(university(page)).toHaveText("Another Institute")
})

test("the form can be filled in with the keyboard alone", async ({ page }) => {
  const { id } = await open(page)
  const { keyboard } = page

  await student(page).focus()
  // Held as a finger holds it: the radio follows the arrow while it is down.
  await keyboard.press("ArrowDown", { delay: 100 })
  await expect(lecturer(page)).toBeChecked()
  await keyboard.press("Tab")
  await keyboard.type("+233-24-123-4567")
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(search(page)).toBeFocused()
  await keyboard.press("ArrowDown")
  await keyboard.press("Enter")
  await expect(university(page)).toBeFocused()
  await expect(university(page)).toHaveText("External Engineering Team")
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(page.getByRole("option", { name: "Mechanical" })).toBeFocused()
  await keyboard.press("ArrowDown")
  await expect(page.getByRole("option", { name: "Agricultural" })).toBeFocused()
  await keyboard.press("Enter")

  const department = page.getByRole("combobox", {
    name: "Engineering Department",
  })

  await expect(department).toHaveText("Agricultural")
  await expect(department).toBeFocused()
  await keyboard.press("Tab")
  await expect(page.getByLabel("Workspace Name")).toBeFocused()
  await keyboard.type("Solar Dryer Team")
  await keyboard.press("Tab")
  await expect(create(page)).toBeFocused()
  await keyboard.press("Enter")

  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  expect(await setUpOf(id)).toMatchObject({
    profile: {
      persona: "lecturer",
      phone: "+233241234567",
      university: "External Engineering Team",
      department: "Agricultural",
    },
    workspaces: [{ name: "Solar Dryer Team" }],
  })
})

test("a double click, or two tabs, makes one workspace", async ({
  page,
  context,
}) => {
  const { id } = await open(page)
  const other = await context.newPage()

  await other.goto("/welcome")
  await fill(page)
  await fill(other, "From the other tab")
  await create(page).dblclick()
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })

  await create(other).click()
  await expect(other).toHaveURL(page.url(), { timeout: 30_000 })
  expect((await setUpOf(id)).workspaces).toMatchObject([{ name: WORKSPACE }])
})

test("a lost connection says so, keeps the answers and can be tried again", async ({
  page,
}) => {
  await open(page)
  await fill(page)
  await page.route("**/welcome", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  )
  await create(page).click()

  await expect(
    page.getByText("Your workspace was not made. Try again.")
  ).toBeVisible()
  await expect(page.getByLabel("Workspace Name")).toHaveValue(WORKSPACE)

  await page.unroute("**/welcome")
  await create(page).click()
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
})

test("a member of another's workspace still fills it in, and their own opens", async ({
  page,
}) => {
  const owner = await makePerson("Esi Mansah")
  const theirs = await makeWorkspace(owner.id, "Cassava Processing Group 2026")
  const person = await makePerson("Yaw Frimpong", { setUp: false })

  await joinWorkspace(theirs.id, owner.id, person.id)
  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)
  await onForm(page)
  await page.goto(theirs.path)
  await expect(page).toHaveURL("/welcome")

  await fill(page)
  await create(page).click()
  await expect(place(page).getByRole("link", { name: WORKSPACE })).toBeVisible({
    timeout: 30_000,
  })
  await expect(place(page)).toContainText("Free")
})

test("signing up as a lecturer carries the answer to the form", async ({
  page,
  browser,
}) => {
  const email = newEmail()

  await page.goto("/sign-up?as=lecturer")
  await page.getByLabel("Full name").fill("Dr. K. Mensah-Bonsu")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)

  const signUp = page.waitForRequest("**/api/auth/sign-up/email")

  await page.getByRole("button", { name: "Create account" }).click()
  expect((await signUp).postDataJSON()).toMatchObject({
    callbackURL: "/?as=lecturer",
  })
  await expect(page).toHaveURL(/\/verify-email\?as=lecturer&email=/, {
    timeout: 30_000,
  })

  const resend = page.waitForRequest("**/api/auth/send-verification-email")

  await page.getByRole("button", { name: "Send the link again" }).click()
  expect((await resend).postDataJSON()).toMatchObject({
    callbackURL: "/?as=lecturer",
  })

  // In another browser it asks for a password first.
  const context = await browser.newContext()
  const other = await context.newPage()

  await other.goto(await confirmLink(email, undefined, "/?as=lecturer"))
  await other.getByLabel("Password").fill("my-own-password")
  await other.getByRole("button", { name: "Confirm and sign in" }).click()
  await onForm(other)
  await expect(lecturer(other)).toBeChecked()
  await student(other).click()
  await expect(student(other)).toBeChecked()
  await context.close()
})

test("any other `as` is ignored", async ({ page }) => {
  await open(page)

  for (const query of ["?as=admin", "?as=", "?as=lecturer&as=student"]) {
    await page.goto(`/welcome${query}`)
    await expect(student(page)).toBeChecked()
  }

  await page.goto("/welcome?as=lecturer")
  await expect(lecturer(page)).toBeChecked()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 375, height: 812 } })

    test("nothing is cut off or scrolls sideways", async ({ page }) => {
      await open(page)
      await fill(page)
      expect(await sidewaysScroll(page)).toBe(0)

      for (const label of [
        page.getByText("Student / Design Team Member"),
        page.getByText("Lecturer / Faculty Supervisor"),
        university(page),
      ]) {
        expect(
          await label.evaluate((each) => each.scrollWidth - each.clientWidth)
        ).toBeLessThanOrEqual(0)
      }

      await university(page).click()
      await expect(search(page)).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}
