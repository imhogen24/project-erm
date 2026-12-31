import { randomUUID } from "node:crypto"

import {
  confirmLink,
  fillSignIn,
  makeContact,
  makeGroup,
  makePerson,
  makeStaff,
  newEmail,
  PASSWORD,
  setUpOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const LIST = "Departments and associations"

const START = "Supervisors to confirm"

const STUDENT_REFUSED = "A student cannot be a department contact."

const PHONE = { width: 375, height: 812 }

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const dialog = (page: Page) => page.getByRole("dialog")

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const university = (page: Page) =>
  page.getByRole("combobox", { name: "University / Organization" })

async function newStaff() {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  return staff
}

// Each test has a university of its own, since the database keeps every one.
const newUniversity = () => `University ${randomUUID().slice(0, 8)}`

const mechanicalAt = (name: string) =>
  ({
    kind: "department",
    university: name,
    department: "Mechanical",
    emailDomains: "university.example",
  }) as const

async function newDepartment(staff: string) {
  const name = newUniversity()

  return { name, ...(await makeGroup(staff, mechanicalAt(name))) }
}

const newAssociation = (staff: string) =>
  makeGroup(staff, {
    kind: "association",
    name: `Chapter ${randomUUID().slice(0, 8)}`,
  })

async function pickDepartment(page: Page, name: string) {
  await dialog(page)
    .getByRole("combobox", { name: "Engineering Department" })
    .click()
  await page.getByRole("option", { name }).click()
}

async function fillContact(page: Page, email: string) {
  await dialog(page).getByLabel("Name").fill("Dr. Yaw Mensah")
  await dialog(page).getByLabel("Email").fill(email)
  await dialog(page).getByLabel("How you checked them").fill("Called them")
  await dialog(page).getByRole("button", { name: "Add contact" }).click()
}

test("staff open the list, add a department and are refused the same one twice", async ({
  page,
}) => {
  const staff = await newStaff()
  const name = newUniversity()

  await signIn(page, staff.email, START)
  await expect(page).toHaveURL("/supervisors")
  // With the number that waits, when any does.
  await expect(
    sidebar(page).getByRole("navigation").getByRole("link")
  ).toHaveText([/^Waiting list/, "Teams", LIST, /^Received feedback/])
  await sidebar(page).getByRole("link", { name: LIST }).click()
  await expect(heading(page, LIST)).toBeVisible()

  for (const [department, domains] of [
    ["Agricultural", "@University.example, uni.example"],
    ["Agricultural", "uni.example"],
  ] as const) {
    await page.getByRole("button", { name: "Add department" }).click()
    await university(page).click()
    await page.getByPlaceholder("Search or type a name").fill(name)
    await page.getByRole("option", { name: `Use “${name}”` }).click()
    await pickDepartment(page, department)
    await dialog(page).getByLabel("University email domains").fill("university")
    await dialog(page).getByRole("button", { name: "Add department" }).click()
    await expect(
      dialog(page).getByText("Enter a domain, such as university.edu.")
    ).toBeVisible()
    await dialog(page).getByLabel("University email domains").fill(domains)
    await dialog(page).getByRole("button", { name: "Add department" }).click()

    if (domains.startsWith("@")) {
      await expect(dialog(page)).toBeHidden()
    }
  }

  await expect(
    dialog(page).getByText("This department is already listed.")
  ).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("searchbox", { name: /Search/ }).fill(name)
  await expect(page.getByText("No associations match the search")).toBeVisible()
  // Adding one is no answer to a search.
  await expect(page.getByText("Press Add association")).toHaveCount(0)
  await expect(row(page, name).getByRole("cell").last()).toContainText("0")

  await row(page, name).getByRole("link", { name: "Agricultural" }).click()
  await expect(heading(page, "Agricultural")).toBeVisible()
  await expect(page.getByText("university.example, uni.example")).toBeVisible()
})

test("External Engineering Team is not among the universities", async ({
  page,
}) => {
  await signIn(page, (await newStaff()).email, START)
  await page.goto("/groups")
  await page.getByRole("button", { name: "Add department" }).click()
  await university(page).click()

  await expect(page.getByRole("option")).toHaveText([/Kwame Nkrumah/])
})

test("staff edit a department, add a contact and remove them after a question", async ({
  page,
}) => {
  const staff = await newStaff()
  const { path } = await newDepartment(staff.id)
  const student = await makePerson("Kwaku Boateng")
  const email = newEmail()

  await signIn(page, staff.email, START)
  await page.goto(path)

  await page.getByRole("button", { name: "Edit" }).click()
  await expect(dialog(page).getByLabel("University email domains")).toHaveValue(
    "university.example"
  )
  await dialog(page).getByLabel("University email domains").fill("uni.example")
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Email domains: uni.example")).toBeVisible()

  await page.getByRole("button", { name: "Add contact" }).click()
  await fillContact(page, student.email)
  await expect(dialog(page).getByText(STUDENT_REFUSED)).toBeVisible()

  await fillContact(page, email)
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, email)).toContainText("Not signed up yet")
  await expect(row(page, email)).toContainText("Called them")

  const bin = page.getByRole("button", { name: "Remove Dr. Yaw Mensah" })

  const question = page.getByRole("alertdialog", {
    name: "Remove Dr. Yaw Mensah?",
  })

  await bin.click()
  await question.getByRole("button", { name: "Keep them" }).click()
  await expect(row(page, email)).toBeVisible()

  await bin.click()
  await question.getByRole("button", { name: "Remove" }).click()
  await expect(row(page, email)).toHaveCount(0)
  await expect(page.getByText("No contacts yet")).toBeVisible()
  await expect(
    page.getByText("Press Add contact to list the first one.")
  ).toBeVisible()
})

test("a contact reads their own page, and loses it at the next page once removed", async ({
  page,
  browser,
}) => {
  const staff = await newStaff()
  const { path } = await newDepartment(staff.id)
  const other = await newDepartment(staff.id)
  const name = "Prof. Akua Sarpong"
  // Not set up, so the account is no student's.
  const akua = await makePerson(name, { setUp: false })

  await makeContact(staff.id, path.split("/").at(-1)!, {
    name,
    email: akua.email,
    position: "department_contact",
  })

  await page.goto("/sign-in")
  await fillSignIn(page, akua.email, PASSWORD)
  await expect(heading(page, "Set up your account")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByLabel("Workspace Name")).toHaveCount(0)
  await expect(
    page.getByRole("radio", { name: "Lecturer / Faculty Supervisor" })
  ).toBeChecked()

  await page.getByLabel("Phone / WhatsApp").fill("+233 54 123 4567")
  await university(page).click()
  await page.getByRole("option", { name: /Kwame Nkrumah/ }).click()
  await page.getByRole("combobox", { name: "Engineering Department" }).click()
  await page.getByRole("option", { name: "Mechanical" }).click()

  const student = page.getByRole("radio", {
    name: "Student / Design Team Member",
  })

  const send = page.getByRole("button", { name: "Save and continue" })

  await student.click()
  await send.click()
  await expect(page.getByText(STUDENT_REFUSED)).toBeVisible()

  await page
    .getByRole("radio", { name: "Lecturer / Faculty Supervisor" })
    .click()
  await send.click()
  await expect(page).toHaveURL("/supervisors", { timeout: 30_000 })
  await sidebar(page).getByRole("link", { name: "Mechanical" }).click()
  await expect(page).toHaveURL(path)
  expect(await setUpOf(akua.id)).toMatchObject({
    profile: { persona: "lecturer" },
    workspaces: [],
  })

  await expect(row(page, akua.email)).toBeVisible()
  // Theirs to change is the list of lecturers, and nothing else.
  await expect(page.locator("main").getByRole("button")).toHaveText([
    "Add lecturer",
  ])
  await expect(page.getByText("Called the office")).toHaveCount(0)
  await expect(
    sidebar(page).getByRole("navigation").getByRole("link")
  ).toHaveText(["Feedback", "Waiting list", "Teams", "Mechanical"])

  for (const closed of ["/groups", other.path]) {
    await page.goto(closed)
    await expect(heading(page, "Page not found")).toBeVisible()
  }

  const context = await browser.newContext()
  const office = await context.newPage()

  await signIn(office, staff.email, START)
  await office.goto(path)
  await office.getByRole("button", { name: `Remove ${name}` }).click()
  await office
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect(office.getByText("No contacts yet")).toBeVisible()
  await context.close()

  await page.goto(path)
  await expect(heading(page, "Page not found")).toBeVisible()
})

test("a new association contact signs up, and may say Student", async ({
  page,
}) => {
  const staff = await newStaff()
  const { id, path } = await newAssociation(staff.id)
  const email = newEmail()

  await makeContact(staff.id, id, {
    name: "Kofi Asante",
    email,
    position: "association_admin",
  })

  await page.goto("/sign-up")
  await page.getByLabel("Full name").fill("Kofi Asante")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })
  await page.goto(await confirmLink(email))
  await expect(heading(page, "Set up your account")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByLabel("Workspace Name")).toHaveCount(0)
  await expect(
    page.getByRole("radio", { name: "Student / Design Team Member" })
  ).toBeChecked()

  await page.getByLabel("Phone / WhatsApp").fill("+233 55 123 4567")
  await university(page).click()
  await page.getByRole("option", { name: /Kwame Nkrumah/ }).click()
  await page.getByRole("combobox", { name: "Engineering Department" }).click()
  await page.getByRole("option", { name: "Mechanical" }).click()
  await page.getByRole("button", { name: "Save and continue" }).click()

  await expect(page).toHaveURL("/supervisors", { timeout: 30_000 })
  await page.goto(path)
  await expect(row(page, email)).not.toContainText("Not signed up yet")
})

test("Kwaku Boateng sees no Supervisors, and Page not found at both addresses", async ({
  page,
}) => {
  const { path } = await newDepartment((await newStaff()).id)

  await page.goto("/sign-in")
  await fillSignIn(page, "student.lead@university.example", "password")
  await expect(heading(page, "Your projects")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("Supervisors", { exact: true })).toHaveCount(0)

  for (const closed of ["/groups", path]) {
    const response = await page.goto(closed)

    expect(response?.status()).toBe(404)
    await expect(heading(page, "Page not found")).toBeVisible()
  }
})

test("a contact is added and removed with the keyboard alone", async ({
  page,
}) => {
  const staff = await newStaff()
  const { id, path } = await newAssociation(staff.id)
  const { keyboard } = page

  await makeContact(staff.id, id, {
    name: "Esi Mansah",
    email: newEmail(),
    position: "association_admin",
  })

  await signIn(page, staff.email, START)
  await page.goto(path)

  await page.getByRole("button", { name: "Add contact" }).focus()
  await keyboard.press("Enter")
  await expect(dialog(page).getByLabel("Name")).toBeFocused()
  await keyboard.type("Kofi Asante")
  await keyboard.press("Tab")
  await keyboard.type(newEmail())
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(
    page.getByRole("option", { name: "Association admin" })
  ).toBeFocused()
  await keyboard.press("ArrowDown")
  await expect(
    page.getByRole("option", { name: "Faculty patron" })
  ).toBeFocused()
  await keyboard.press("Enter")
  await expect(dialog(page).getByRole("combobox")).toHaveText("Faculty patron")
  await keyboard.press("Tab")
  await keyboard.type("Called them")
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, "Faculty patron")).toBeVisible()

  await page.getByRole("button", { name: "Remove Kofi Asante" }).focus()
  await keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Keep them" })).toBeFocused()
  await keyboard.press("Tab")
  await keyboard.press("Enter")

  // Focus goes on to the bin that is left, then to Add contact.
  await expect(row(page, "Kofi Asante")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: "Remove Esi Mansah" })
  ).toBeFocused()
  await keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Keep them" })).toBeFocused()
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(page.getByText("No contacts yet")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add contact" })).toBeFocused()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: PHONE })

    test("nothing scrolls sideways, and the menu has the same link", async ({
      page,
    }) => {
      const staff = await newStaff()
      const { id, path } = await newDepartment(staff.id)

      await makeContact(staff.id, id, {
        name: "Prof. Akua Sarpong",
        email: newEmail(),
        position: "department_contact",
      })
      await signIn(page, staff.email, START)
      await page.goto("/groups")
      expect(await sidewaysScroll(page)).toBe(0)

      await page.goto(path)
      await expect(page.getByText("Not signed up yet")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)

      await page.getByRole("button", { name: "Add contact" }).click()

      const box = (await dialog(page).boundingBox())!

      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      await page.keyboard.press("Escape")

      await page.getByRole("button", { name: "Menu" }).click()
      await dialog(page).getByRole("link", { name: LIST }).click()
      await expect(page).toHaveURL("/groups")
    })
  })
}
