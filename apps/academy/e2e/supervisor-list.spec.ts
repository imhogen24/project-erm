import { randomUUID } from "node:crypto"

import {
  makeContact,
  makeGroup,
  makeLecturerContact,
  makePerson,
  makeStaff,
  newEmail,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

// Where staff, and a contact with no workspace, start.
const START = "Supervisors to confirm"

const STUDENT_REFUSED =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const KWAKU = "student.lead@university.example"

const dialog = (page: Page) => page.getByRole("dialog")

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const search = (page: Page) => page.getByRole("searchbox", { name: /Search/ })

async function newStaff() {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  return staff
}

const newDepartment = (staff: string) =>
  makeGroup(staff, {
    kind: "department",
    university: `University ${randomUUID().slice(0, 8)}`,
    department: "Mechanical",
    emailDomains: "example.com",
  })

const newAssociation = (staff: string) =>
  makeGroup(staff, {
    kind: "association",
    name: `Chapter ${randomUUID().slice(0, 8)}`,
  })

type Typed = { name: string; email: string; phone?: string; title?: string }

async function fill(
  page: Page,
  { name, email, phone = "", title = "Senior Lecturer" }: Typed
) {
  await dialog(page).getByLabel("Name").fill(name)
  await dialog(page).getByLabel("Email").fill(email)
  await dialog(page).getByLabel("Phone").fill(phone)
  await dialog(page).getByLabel("Academic Title").fill(title)
  await dialog(page).getByRole("button", { name: "Add lecturer" }).click()
}

test("a contact adds lecturers, is refused a student and themselves, searches, and removes one after a question", async ({
  page,
}) => {
  const staff = await newStaff()
  const { id, path } = await newDepartment(staff.id)
  const akua = await makeLecturerContact(staff.id, id)
  const efua = newEmail()

  await signIn(page, akua.email, START)
  await page.goto(path)
  await expect(page.getByText("No lecturers yet")).toBeVisible()
  await expect(
    page.getByText("Press Add lecturer to start the list.")
  ).toBeVisible()

  await page.getByRole("button", { name: "Add lecturer" }).click()

  for (const typed of [
    { name: "Kwaku Boateng", email: KWAKU },
    { name: "New Person", email: newEmail(), phone: "00233 24 123 4567" },
  ]) {
    await fill(page, typed)
    await expect(dialog(page).getByText(STUDENT_REFUSED)).toBeVisible()
    await expect(dialog(page).getByLabel("Name")).toHaveValue(typed.name)
    await expect(dialog(page).getByLabel("Email")).toHaveValue(typed.email)
    await expect(dialog(page).getByLabel("Academic Title")).toHaveValue(
      "Senior Lecturer"
    )
  }

  await fill(page, { name: akua.name, email: akua.email })
  await expect(
    dialog(page).getByText(
      "You cannot add yourself. Ask IMHOGEN or another contact."
    )
  ).toBeVisible()

  await fill(page, {
    name: "Dr. Efua Quaye",
    email: efua,
    phone: "024 123 4567",
  })
  await expect(
    dialog(page).getByText(
      "Enter the number with its country code, such as +233 24 123 4567."
    )
  ).toBeVisible()

  await fill(page, {
    name: "Dr. Efua Quaye",
    email: efua,
    phone: "+233 50 765 4321",
  })
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, efua)).toContainText("Senior Lecturer")
  await expect(row(page, efua)).toContainText("+233507654321")
  await expect(row(page, efua)).toContainText(akua.name)
  await expect(row(page, efua)).not.toContainText("Other email")

  await page.getByRole("button", { name: "Add lecturer" }).click()
  await fill(page, { name: "Dr. Nana Adjei", email: "n.adjei@mail.example" })
  await expect(row(page, "n.adjei@mail.example")).toContainText("Other email")

  await search(page).fill("quay")
  await expect(row(page, "Dr. Nana Adjei")).toHaveCount(0)
  await expect(row(page, efua)).toBeVisible()
  await search(page).fill("nothing")
  await expect(page.getByText("Nobody matches the search")).toBeVisible()
  await search(page).fill("")
  await expect(row(page, "Dr. Nana Adjei")).toBeVisible()

  const bin = page.getByRole("button", { name: "Remove Dr. Efua Quaye" })

  const question = page.getByRole("alertdialog", {
    name: "Remove Dr. Efua Quaye?",
  })

  await bin.click()
  await expect(question).toContainText(
    "Teams they already supervise keep them."
  )
  await question.getByRole("button", { name: "Keep them" }).click()
  await expect(row(page, efua)).toBeVisible()
  await bin.click()
  await question.getByRole("button", { name: "Remove" }).click()
  await expect(row(page, efua)).toHaveCount(0)

  await page.getByRole("button", { name: "Add lecturer" }).click()
  await fill(page, { name: "Dr. Efua Quaye", email: efua })
  await expect(row(page, efua)).toBeVisible()
})

test("a refusal is gone once the form is sent again, and only what is wrong now shows", async ({
  page,
}) => {
  const staff = await newStaff()
  const { path } = await newDepartment(staff.id)

  await signIn(page, staff.email, START)
  await page.goto(path)
  await page.getByRole("button", { name: "Add lecturer" }).click()
  await fill(page, { name: "Kwaku Boateng", email: KWAKU })
  await expect(dialog(page).getByText(STUDENT_REFUSED)).toBeVisible()

  await fill(page, {
    name: "Ing. Someone Else",
    email: newEmail(),
    phone: "024 555 1234",
  })
  await expect(
    dialog(page).getByText("Enter the number with its country code", {
      exact: false,
    })
  ).toBeVisible()
  await expect(dialog(page).getByText(STUDENT_REFUSED)).toHaveCount(0)
})

test("what is added while a search is on shows, and the search is cleared", async ({
  page,
}) => {
  const staff = await newStaff()
  const { path } = await newDepartment(staff.id)
  const association = `Chapter ${randomUUID().slice(0, 8)}`

  await signIn(page, staff.email, START)
  await page.goto("/groups")
  await search(page).fill("nothing")
  await expect(page.getByText("No associations match the search")).toBeVisible()
  await page.getByRole("button", { name: "Add association" }).click()
  await dialog(page).getByLabel("Name").fill(association)
  await dialog(page).getByRole("button", { name: "Add association" }).click()
  await expect(row(page, association)).toBeVisible()
  await expect(search(page)).toHaveValue("")

  await page.goto(path)

  for (const name of ["Dr. Efua Quaye", "Dr. Nana Adjei"]) {
    await search(page).fill("efua")
    await expect(page).toHaveURL(/q=efua/)
    await page.getByRole("button", { name: "Add lecturer" }).click()
    await fill(page, { name, email: newEmail() })
    await expect(row(page, name)).toBeVisible()
    await expect(page).toHaveURL(path)
    await expect(search(page)).toHaveValue("")
  }

  await expect(row(page, "Dr. Efua Quaye")).toBeVisible()
})

test("staff change an account to lecturer, but not a student on a team", async ({
  page,
}) => {
  const staff = await newStaff()
  const student = await makePerson("Dr. Selorm Agbeko")

  await signIn(page, staff.email, START)
  await page.goto("/groups")
  await page.getByRole("button", { name: "Change to lecturer" }).click()

  const change = async (email: string) => {
    await dialog(page).getByLabel("Email").fill(email)
    await dialog(page).getByLabel("Why").fill("Left the form on Student")
    await dialog(page)
      .getByRole("button", { name: "Change to lecturer" })
      .click()
  }

  await change(KWAKU)
  await expect(
    dialog(page).getByText(
      "This person is a student on a team, so the account stays a student's."
    )
  ).toBeVisible()
  await change(newEmail())
  await expect(
    dialog(page).getByText("No account uses this email.")
  ).toBeVisible()
  await change(student.email)
  await expect(dialog(page).getByRole("status")).toHaveText(
    "The account is a lecturer's now."
  )
  await page.keyboard.press("Escape")

  // The form starts afresh.
  await page.getByRole("button", { name: "Change to lecturer" }).click()
  await expect(dialog(page).getByLabel("Email")).toHaveValue("")
  await change(student.email)
  await expect(
    dialog(page).getByText("This account is a lecturer already.")
  ).toBeVisible()
})

test("an expert is added and removed with the keyboard alone", async ({
  page,
}) => {
  const staff = await newStaff()
  const { path } = await newAssociation(staff.id)
  const { keyboard } = page

  await signIn(page, staff.email, START)
  await page.goto(path)
  await expect(
    page.getByRole("heading", { name: "Approved outside experts" })
  ).toBeVisible()

  await page.getByRole("button", { name: "Add expert" }).focus()
  await keyboard.press("Enter")
  await expect(dialog(page).getByLabel("Name")).toBeFocused()

  for (const typed of [
    "Ing. Yaa Boakye",
    newEmail(),
    "",
    "Production engineer, Boakye Millworks",
  ]) {
    await keyboard.type(typed)
    await keyboard.press("Tab")
  }

  await expect(
    dialog(page).getByRole("button", { name: "Add expert" })
  ).toBeFocused()
  await keyboard.press("Enter")
  await expect(row(page, "Ing. Yaa Boakye")).toContainText("Boakye Millworks")

  await page.getByRole("button", { name: "Remove Ing. Yaa Boakye" }).focus()
  await keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Keep them" })).toBeFocused()
  await keyboard.press("Tab")
  await keyboard.press("Enter")
  await expect(page.getByText("No experts yet")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add expert" })).toBeFocused()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: { width: 375, height: 812 } })

    test("the list and its dialogs do not scroll sideways", async ({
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
      await page.getByRole("button", { name: "Change to lecturer" }).click()
      await expect(dialog(page)).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)

      await page.goto(path)
      await page.getByRole("button", { name: "Add lecturer" }).click()
      await fill(page, {
        name: "Dr. K. Mensah-Bonsu",
        email: `a.very.long.name.of.a.lecturer.${newEmail()}`,
        phone: "+233 50 123 4567",
        title: "Senior Lecturer (Course PM)",
      })
      await expect(row(page, "Dr. K. Mensah-Bonsu")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}
