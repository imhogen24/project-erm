import { randomUUID } from "node:crypto"

import { addStaff } from "@/server/staff/staff"
import { createVoucher } from "@/server/vouchers/save-voucher"

import {
  makeContact,
  makeGroup,
  makePerson,
  makeStaff,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { placesOf } from "./support/frame"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const DAY_MS = 24 * 60 * 60 * 1000

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const dialog = (page: Page) => page.getByRole("dialog")

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

// "31 Aug 2027".
const shown = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))

async function newFinance() {
  const person = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, person.email, "Finance"))

  return person
}

// A department of its own for each test, since the database keeps every one, and its
// contact.
async function newDepartment() {
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const contact = await makePerson("Akua Sarpong", { persona: "lecturer" })
  const university = `University ${randomUUID().slice(0, 8)}`

  await makeStaff(staff.email)

  const group = await makeGroup(staff.id, {
    kind: "department",
    university,
    department: "Mechanical",
    emailDomains: "university.example",
  })

  await makeContact(staff.id, group.id, {
    name: contact.name,
    email: contact.email,
    position: "department_contact",
  })

  return { ...group, staff, contact, university }
}

const newVoucher = (finance: { id: string }, groupId: string) =>
  withDatabase((database) =>
    createVoucher({
      ctx: { database, actor: finance.id },
      input: {
        groupId,
        dialogId: randomUUID(),
        teams: "10",
        paymentReference: "BANK-2026-1187",
        paidOn: inDays(0),
        lastDay: inDays(200),
      },
    })
  )

// Picks a day in the calendar of a dialog's field.
async function pickDay(page: Page, field: string, day: string) {
  const [year, month, date] = day.split("-").map(Number)

  await dialog(page).getByLabel(field).click()
  await page.getByRole("combobox", { name: /year/i }).selectOption(`${year}`)
  await page
    .getByRole("combobox", { name: /month/i })
    .selectOption(`${month! - 1}`)
  await page
    .locator("[data-slot=calendar] td:not([data-outside=true]) button")
    .filter({ hasText: new RegExp(`^${date}$`) })
    .click()
  await expect(dialog(page).getByLabel(field)).toHaveText(shown(day))
  // It fades out, and is a dialog too until it has.
  await expect(page.locator("[data-slot=calendar]")).toHaveCount(0)
}

test("finance staff land on Vouchers, create one, move its last day and stop it", async ({
  page,
}) => {
  const finance = await newFinance()
  const { university } = await newDepartment()
  const name = `Mechanical, ${university}`

  await signIn(page, finance.email, "Vouchers")
  await expect(page).toHaveURL("/finance/vouchers")
  expect(await placesOf(page)).toEqual(["Vouchers", "Payments"])

  await page.getByRole("button", { name: "Create voucher" }).click()

  const send = dialog(page).getByRole("button", { name: "Create voucher" })

  // Everything that is missing is marked, and each mark goes once it is right.
  await send.press("Enter")
  await expect(dialog(page).locator('[aria-invalid="true"]')).toHaveCount(5)

  // The pick list too, in red and not in the grey of the focus it was given.
  const department = dialog(page).getByRole("combobox", { name: "Department" })

  await expect(department).toBeFocused()
  await expect
    .poll(() =>
      department.evaluate((field) => {
        const red = document.createElement("i")

        red.style.boxShadow =
          "0 0 0 3px color-mix(in oklab, var(--destructive) 45%, transparent)"
        field.after(red)

        const wanted = getComputedStyle(red).boxShadow

        red.remove()

        return getComputedStyle(field).boxShadow === wanted
      })
    )
    .toBe(true)

  await dialog(page).getByRole("combobox", { name: "Department" }).click()
  await page.getByPlaceholder("Search departments").fill(university)
  await page.getByRole("option", { name }).click()

  const teams = dialog(page).getByLabel("Teams paid for")
  const tooFew = dialog(page).getByText("A voucher is for at least 10 teams.")

  await teams.fill("9")
  await expect(tooFew).toBeVisible()
  await expect(dialog(page).getByLabel("Amount")).toHaveText("-")
  await teams.fill("10")
  await expect(tooFew).toHaveCount(0)
  await expect(dialog(page).getByLabel("Amount")).toHaveText("GHS 1,500")

  await dialog(page).getByLabel("Payment reference").fill("BANK-2026-1187")
  // A refused form leads to its first wrong field, also when that is a date.
  await send.click()
  await expect(dialog(page).getByLabel("Paid on")).toBeFocused()
  await pickDay(page, "Paid on", inDays(1))
  await expect(
    dialog(page).getByText("Pick today or an earlier day.")
  ).toBeVisible()
  await pickDay(page, "Paid on", inDays(0))
  await pickDay(page, "Last day to use it", inDays(0))
  await expect(dialog(page).getByText("Pick a day after today.")).toBeVisible()
  await pickDay(page, "Last day to use it", inDays(200))
  await expect(dialog(page).locator('[aria-invalid="true"]')).toHaveCount(0)
  await send.dblclick()

  await expect(heading(page, name)).toBeVisible({ timeout: 30_000 })
  await expect(
    page.getByText(/^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/)
  ).toBeVisible()
  await expect(page.locator("#voucher-state")).toHaveText("Active")

  // Its lines, without the names of the columns, which a narrow list does not have.
  const history = page
    .getByRole("table", { name: "History" })
    .getByRole("row")
    .filter({ has: page.getByRole("cell") })

  await page.getByRole("button", { name: "Change last day" }).click()
  await pickDay(page, "Last day to use it", inDays(300))
  await dialog(page).getByRole("button", { name: "Save" }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(
    page.getByRole("button", { name: "Change last day" })
  ).toBeFocused()
  await expect(history.nth(0)).toContainText(
    `Last day changed from ${shown(inDays(200))} to ${shown(inDays(300))}`
  )

  // With the keyboard alone.
  await page.getByRole("button", { name: "Stop voucher" }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page).getByLabel("Reason")).toBeFocused()

  const stop = dialog(page).getByRole("button", { name: "Stop voucher" })

  await page.keyboard.press("Tab")
  await expect(stop).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(dialog(page).getByText("Write a reason.")).toBeVisible()
  await expect(dialog(page).getByLabel("Reason")).toBeFocused()
  await page.keyboard.type("the department asked for it")
  await expect(dialog(page).getByText("Write a reason.")).toHaveCount(0)
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")

  await expect(page.locator("#voucher-state")).toHaveText("Stopped")
  await expect(page.locator("#voucher-state")).toBeFocused()
  await expect(
    page.getByRole("button", { name: /Change last day|Stop voucher/ })
  ).toHaveCount(0)
  await expect(history.nth(0)).toContainText(
    "Stopped: the department asked for it"
  )

  // One voucher, though Create was pressed twice.
  await page.getByRole("link", { name: "Vouchers" }).last().click()
  await expect(heading(page, "Vouchers")).toBeVisible()
  await page
    .getByRole("searchbox", { name: "Search vouchers" })
    .fill(university)
  await expect(page).toHaveURL(/q=/)
  await expect(page.getByRole("link", { name })).toHaveCount(1)

  await page.getByRole("searchbox", { name: "Search vouchers" }).fill("zzzz")
  await expect(page.getByText("No voucher matches")).toBeVisible()
  await page.getByRole("button", { name: "Clear search" }).click()
  await expect(
    page.getByRole("searchbox", { name: "Search vouchers" })
  ).toBeFocused()
  await expect(page.getByText("No voucher matches")).toHaveCount(0)
})

test("a voucher somebody else stopped says so, and the page follows", async ({
  page,
  context,
}) => {
  const finance = await newFinance()
  const { id } = await newVoucher(finance, (await newDepartment()).id)

  await signIn(page, finance.email, "Vouchers")
  await page.goto(`/finance/vouchers/${id}`)

  const other = await context.newPage()

  await other.goto(`/finance/vouchers/${id}`)

  for (const each of [page, other]) {
    await each.getByRole("button", { name: "Stop voucher" }).click()
    await dialog(each).getByLabel("Reason").fill("They asked")
    await dialog(each).getByRole("button", { name: "Stop voucher" }).click()

    if (each === page) {
      await expect(page.locator("#voucher-state")).toHaveText("Stopped")
    }
  }

  await expect(
    dialog(other).getByText("This voucher is stopped already.")
  ).toBeVisible()
  await other.keyboard.press("Escape")
  await expect(other.locator("#voucher-state")).toHaveText("Stopped")
  await expect(other.locator("#voucher-state")).toBeFocused()
})

test("the department's contact reads and copies the code, and IMHOGEN staff see none", async ({
  page,
  context,
  browser,
}) => {
  const finance = await newFinance()
  const group = await newDepartment()

  await newVoucher(finance, group.id)
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await signIn(page, group.contact.email, "Supervisors to confirm")
  await page.goto(group.path)

  const box = page.getByRole("region", { name: "Vouchers" })

  await expect(box.getByRole("row")).toHaveCount(2)
  await expect(box).not.toContainText(/GHS|BANK/)
  await box.getByRole("button", { name: /^Copy the code/ }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){2}$/
  )
  expect((await page.goto("/finance/vouchers"))?.status()).toBe(404)

  const theirs = await browser.newPage()

  await signIn(theirs, group.staff.email, "Supervisors to confirm")
  await theirs.goto(group.path)
  await expect(theirs.getByRole("region", { name: "Contacts" })).toBeVisible()
  await expect(theirs.getByRole("region", { name: "Vouchers" })).toHaveCount(0)
  expect((await theirs.goto("/finance/vouchers"))?.status()).toBe(404)
  await theirs.close()
})

test("finance staff find no groups and no project", async ({ page }) => {
  const finance = await newFinance()
  const group = await newDepartment()

  await signIn(page, finance.email, "Vouchers")

  for (const closed of [
    "/groups",
    group.path,
    "/supervisors",
    `/projects/${randomUUID()}`,
  ]) {
    expect((await page.goto(closed))?.status()).toBe(404)
  }

  await page.goto("/projects")
  await expect(page.getByText("No projects yet")).toBeVisible()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`on a phone in ${colorScheme}`, () => {
    test.use({ colorScheme, viewport: PHONE })

    test("nothing scrolls sideways", async ({ page }) => {
      const finance = await newFinance()
      const group = await newDepartment()
      const { id } = await newVoucher(finance, group.id)

      await signIn(page, finance.email, "Vouchers")
      expect(await sidewaysScroll(page)).toBe(0)
      await page.getByRole("button", { name: "Create voucher" }).click()

      const box = (await dialog(page).boundingBox())!

      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
      await page.keyboard.press("Escape")
      await page.goto(`/finance/vouchers/${id}`)
      await expect(page.getByRole("table", { name: "History" })).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    })
  })
}
