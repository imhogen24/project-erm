import { randomUUID } from "node:crypto"

import {
  askSupervisor,
  fillSignIn,
  makeContact,
  makeGroup,
  makeLecturerContact,
  makePerson,
  makeStaff,
  makeWorkspace,
  newEmail,
  PASSWORD,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const TITLE = "Supervisors to confirm"

const PHONE = { width: 375, height: 812 }

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const waitingList = (page: Page) =>
  sidebar(page).getByRole("link", { name: /^Waiting list/ })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const dialog = (page: Page) => page.getByRole("dialog")

const bell = (page: Page) =>
  page.locator('[data-testid="notification-bell"]:visible')

// An association of its own with a contact, who has no workspace, and a student.
async function newAssociation() {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  const contact = await makePerson("Prof. Akua Sarpong")

  const { id } = await makeGroup(staff.id, {
    kind: "association",
    name: `Chapter ${randomUUID().slice(0, 8)}`,
  })

  await makeContact(staff.id, id, {
    name: contact.name,
    email: contact.email,
    position: "association_admin",
  })

  return { staff, contact, student: await makePerson("Abena Darkoa"), id }
}

const efua = () => ({ name: "Dr. Efua Quaye", email: newEmail() })

test("a contact confirms with a title, and the student is told", async ({
  page,
  browser,
}) => {
  const { contact, student, id } = await newAssociation()
  const first = `Flour ${randomUUID().slice(0, 8)}`
  const second = `Peeler ${randomUUID().slice(0, 8)}`
  const supervisor = efua()

  await askSupervisor(student, supervisor, { groupId: id, project: first })
  await askSupervisor(student, efua(), { groupId: id, project: second })

  await signIn(page, contact.email, TITLE)
  await expect(page).toHaveURL("/supervisors")
  await expect(page.getByText("2 waiting", { exact: true })).toBeVisible()
  await expect(waitingList(page)).toContainText("2")
  await expect(row(page, first)).toContainText("Abena Darkoa")
  await expect(row(page, first)).toContainText("Today")
  await expect(row(page, first)).not.toContainText(student.email)

  await row(page, first)
    .getByRole("button", { name: /^Confirm/ })
    .click()
  await expect(dialog(page)).toContainText("Confirm Dr. Efua Quaye?")

  const send = dialog(page).getByRole("button", {
    name: "Confirm and add to the list",
  })

  await send.click()
  await expect(dialog(page).getByText("Enter their title.")).toBeVisible()
  await dialog(page)
    .getByLabel("Job title and company")
    .fill("Production engineer, Boakye Millworks")
  await send.click()

  await expect(dialog(page)).toBeHidden()
  await expect(box(page, "Decided")).toContainText(first)
  await expect(box(page, "Decided")).toContainText("Prof. Akua Sarpong")
  await expect(box(page, "Waiting for you")).not.toContainText(first)
  await expect(waitingList(page)).toContainText("1")

  await row(page, second)
    .getByRole("button", { name: /^Refuse/ })
    .click()
  await dialog(page).getByRole("button", { name: "Refuse" }).click()
  await expect(
    dialog(page).getByText("Say why, so the team knows what to do.")
  ).toBeVisible()
  await dialog(page)
    .getByLabel("Reason, sent to the team")
    .fill("Not known to the association")
  await dialog(page).getByRole("button", { name: "Refuse" }).click()
  await expect(box(page, "Waiting for you")).toContainText("Nobody is waiting")
  await expect(row(page, second)).toContainText("Refused")
  await expect(row(page, second)).toContainText("Not known to the association")
  await expect(waitingList(page)).toHaveText("Waiting list")

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, student.email)
  await bell(theirs).click()
  await expect(
    theirs.getByText(`Dr. Efua Quaye is confirmed for ${first}`)
  ).toBeVisible()
  await expect(theirs.getByText("Not known to the association")).toBeVisible()
  await context.close()
})

test("a contact confirms a course supervisor with another email, who is on the staff", async ({
  page,
}) => {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  // A university of its own: each has one Mechanical.
  const { id } = await makeGroup(staff.id, {
    kind: "department",
    university: `Test University ${randomUUID().slice(0, 8)}`,
    department: "Mechanical",
    emailDomains: "university.example",
  })

  const contact = await makeLecturerContact(staff.id, id)
  const project = `Flour ${randomUUID().slice(0, 8)}`

  await askSupervisor(await makePerson("Abena Darkoa"), efua(), {
    groupId: id,
    teamKind: "university_course",
    project,
  })

  await signIn(page, contact.email, TITLE)
  await expect(row(page, project)).toContainText("Other email")
  await row(page, project)
    .getByRole("button", { name: /^Confirm/ })
    .click()

  const send = dialog(page).getByRole("button", {
    name: "Confirm and add to the list",
  })

  await send.click()
  await expect(dialog(page).getByText("Enter their title.")).toBeVisible()
  await expect(
    dialog(page).getByText(
      "Confirm that this person is on the department's staff."
    )
  ).toBeVisible()

  await dialog(page).getByLabel("Academic Title").fill("Senior Lecturer")
  await dialog(page)
    .getByLabel("This person is on the department's staff")
    .check()
  await send.click()
  await expect(dialog(page)).toBeHidden()
  await expect(box(page, "Decided")).toContainText(project)
  await expect(box(page, "Waiting for you")).toContainText("Nobody is waiting")
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a laptop in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 1280, height: 800 } })

    test("the buttons of a waiting request stay in view", async ({ page }) => {
      const { staff, student } = await newAssociation()
      const project = `Slicer ${randomUUID().slice(0, 8)}`

      await askSupervisor(student, efua(), { project })
      await signIn(page, staff.email, TITLE)

      const waiting = box(page, "Waiting for IMHOGEN")
      const edges = (await waiting.boundingBox())!

      for (const name of [/^Confirm/, /^Refuse/]) {
        const button = (await row(page, project)
          .getByRole("button", { name })
          .boundingBox())!

        expect(button.x + button.width).toBeLessThanOrEqual(
          edges.x + edges.width
        )
      }
    })
  })
}

test("the second of two decisions says so, keeps what was typed, and closing it reads the page again", async ({
  page,
  browser,
}) => {
  const { staff, contact, student, id } = await newAssociation()
  const project = `Flour ${randomUUID().slice(0, 8)}`

  await askSupervisor(student, efua(), { groupId: id, project })
  await signIn(page, contact.email, TITLE)
  await row(page, project)
    .getByRole("button", { name: /^Refuse/ })
    .click()

  const reason = dialog(page).getByLabel("Reason, sent to the team")

  await reason.fill("Too late")

  const context = await browser.newContext()
  const office = await context.newPage()

  await signIn(office, staff.email, TITLE)
  await row(office, project)
    .getByRole("button", { name: /^Confirm/ })
    .click()
  await expect(dialog(office).getByRole("textbox")).toHaveCount(0)
  await dialog(office).getByRole("button", { name: "Confirm" }).click()
  await expect(dialog(office)).toBeHidden()
  await expect(box(office, "Decided")).toContainText(project)
  await context.close()

  await dialog(page).getByRole("button", { name: "Refuse" }).click()
  await expect(
    dialog(page).getByText("This request was already decided.")
  ).toBeVisible()
  await expect(reason).toHaveValue("Too late")

  await page.keyboard.press("Escape")
  await expect(box(page, "Decided")).toContainText(project)
  await expect(box(page, "Waiting for you")).toContainText("Nobody is waiting")
})

test("staff see an independent team with the reason", async ({ page }) => {
  const { staff, student } = await newAssociation()
  const project = `Slicer ${randomUUID().slice(0, 8)}`

  await askSupervisor(student, efua(), { project })
  await signIn(page, staff.email, TITLE)
  await expect(box(page, "Waiting for a contact")).toBeVisible()
  await expect(
    box(page, "Waiting for IMHOGEN").getByRole("row").filter({
      hasText: project,
    })
  ).toContainText("Independent team")
})

test("a contact with a workspace starts there, and has the link", async ({
  page,
}) => {
  const { contact } = await newAssociation()
  const workspace = await makeWorkspace(contact.id, "Solar Dryer Team")

  await signIn(page, contact.email)
  await expect(page).toHaveURL(workspace.path)
  await waitingList(page).click()
  await expect(page).toHaveURL("/supervisors")
  await expect(waitingList(page)).toHaveAttribute("aria-current", "page")
})

test("a student sees neither the page nor its link", async ({ page }) => {
  await page.goto("/sign-in")
  await fillSignIn(page, "student.lead@university.example", "password")
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  await expect(waitingList(page)).toHaveCount(0)

  const response = await page.goto("/supervisors")

  expect(response?.status()).toBe(404)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: PHONE })

    test("the keyboard alone decides, and nothing scrolls sideways", async ({
      page,
    }) => {
      const { contact, student, id } = await newAssociation()
      const { keyboard } = page
      const first = `Flour ${randomUUID().slice(0, 8)}`
      const second = `Peeler ${randomUUID().slice(0, 8)}`

      await askSupervisor(student, efua(), { groupId: id, project: first })
      await askSupervisor(student, efua(), { groupId: id, project: second })

      await page.goto("/sign-in")
      await fillSignIn(page, contact.email, PASSWORD)
      await expect(row(page, first)).toBeVisible({ timeout: 30_000 })
      expect(await sidewaysScroll(page)).toBe(0)

      const confirm = (project: string) =>
        row(page, project).getByRole("button", { name: /^Confirm/ })

      await confirm(first).focus()
      await keyboard.press("Enter")
      await expect(dialog(page).getByRole("textbox")).toBeFocused()
      await keyboard.type("Engineer, Millworks")
      await keyboard.press("Enter")
      await expect(box(page, "Decided")).toContainText(first)
      await expect(confirm(second)).toBeFocused()

      // On to Refuse, which asks why.
      await keyboard.press("Tab")
      await keyboard.press("Enter")
      await expect(dialog(page).getByRole("textbox")).toBeFocused()
      await keyboard.type("Not known here")
      await keyboard.press("Tab")
      await keyboard.press("Enter")
      await expect(box(page, "Decided")).toContainText(second)
      await expect(page.locator("#decided")).toBeFocused()
      expect(await sidewaysScroll(page)).toBe(0)

      await page.getByRole("button", { name: "Menu" }).click()
      await expect(
        dialog(page).getByRole("link", { name: /^Waiting list/ })
      ).toBeVisible()
    })
  })
}
