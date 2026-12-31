import { shownDay } from "@imhogen/engine/fields/shown-day"

import { lastDayOf } from "@/lib/plan-passes"
import { dayOf } from "@/lib/project-calendar"

import {
  fillSignIn,
  joinWorkspace,
  makePerson,
  makeProject,
  makeWorkspace,
  PASSWORD,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { practise } from "./support/practice"
import { expect, test, type Page } from "./support/test"

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const dialogOf = (page: Page) => page.getByRole("dialog")

const until = (weeks: 16 | 32, endsOn?: string) =>
  lastDayOf(
    { plan: "capstone_pro", weeks },
    {
      day: dayOf(new Date()),
      now: endsOn
        ? { plan: "capstone_pro", endsOn }
        : { plan: "academy_free", endsOn: null },
    }
  )

async function as(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await signIn(page, email)
  await page.goto(path)
}

test("the owner starts a purchase with the keyboard, changes it, and the team pays it", async ({
  page,
}) => {
  test.slow()

  const owner = await makePerson("Abla Mensah")
  const member = await makePerson("Yaw Tetteh")
  const outside = await makePerson("Efua Quaye", { persona: "lecturer" })
  const workspace = await makeWorkspace(owner.id, "Cassava Washer Team")
  const path = `${workspace.path}/plan`
  const dialog = dialogOf(page)
  const long = dialog.getByRole("radiogroup", { name: "How long?" })
  const how = dialog.getByRole("radiogroup", { name: "How do you pay?" })
  const next = dialog.getByRole("button", { name: "Continue" })

  await joinWorkspace(workspace.id, owner.id, member.id)

  // A member reads the page, and starts nothing.
  await signIn(page, member.email)
  await page.goto(path)
  await expect(box(page, "Plan")).toContainText("Academy Free")
  await expect(page.getByText("No payments yet")).toBeVisible()
  await expect(button(page, "Buy Capstone Pro")).toHaveCount(0)

  await as(page, owner.email, path)
  await expect(
    page.getByRole("link", { name: "Plan", exact: true }).first()
  ).toHaveAttribute("aria-current", "page")
  await button(page, "Buy Capstone Pro").focus()
  await page.keyboard.press("Enter")

  // In a hurry: both questions are marked, and each message goes with its answer.
  await next.click()
  await expect(dialog.getByText("Choose one.")).toHaveCount(2)
  await expect(long).toHaveAttribute("aria-invalid", "true")
  await expect(how).toHaveAttribute("aria-invalid", "true")
  await expect(long.getByRole("radio").first()).toBeFocused()
  await page.keyboard.press("Space")
  await expect(dialog.getByText("Choose one.")).toHaveCount(1)
  await expect(
    dialog.getByText(`Until ${shownDay(until(16))}`, { exact: true })
  ).toBeVisible()
  await expect(dialog.getByText("2 students, GHS 200 each")).toBeVisible()
  await how.getByRole("radio", { name: /Split equally/ }).focus()
  await page.keyboard.press("Space")
  await expect(dialog.getByText("Choose one.")).toHaveCount(0)
  await next.focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
  await expect(button(page, "Pay my share, GHS 200")).toBeFocused()

  // What paying agrees to stands with the buttons, each policy in a tab of its own.
  for (const [name, href] of [
    ["terms of service", "/terms-of-service"],
    ["refund policy", "/delivery-and-refund-policy"],
  ] as const) {
    const link = page.getByRole("link", {
      name: `${name} (opens in a new tab)`,
    })

    await expect(link).toHaveAttribute("href", href)
    await expect(link).toHaveAttribute("target", "_blank")
  }

  await expect(box(page, "Purchase")).toContainText("Not paid")
  await expect(box(page, "Shares")).toContainText("0 of 2 shares paid")

  // Change holds the answers.
  await button(page, "Change").click()
  await expect(long.getByRole("radio", { name: /16 weeks/ })).toBeChecked()
  await long.getByRole("radio", { name: /32 weeks/ }).click()
  await next.click()
  await expect(dialog).toBeHidden()
  await expect(button(page, "Change")).toBeFocused()
  await expect(box(page, "Purchase")).toContainText("Capstone Pro, 32 weeks")
  await expect(box(page, "Purchase")).toContainText("GHS 700")

  await as(page, member.email, path)
  await button(page, "Pay my share, GHS 350").click()
  await expect(
    page.getByRole("heading", { name: "Practice payment" })
  ).toBeVisible()
  await expect(page.getByText("Cassava Washer Team")).toBeVisible()
  await practise(page, "Fail")
  await expect(page.getByText(/did not go through/)).toBeVisible()
  await button(page, "Pay my share, GHS 350").click()
  await practise(page, "Pay")
  await expect(box(page, "Purchase")).toContainText("Part paid")
  await expect(box(page, "Shares")).toContainText("1 of 2 shares paid")

  // Money has counted, so nothing changes any more.
  await as(page, owner.email, path)
  await expect(button(page, "Pay my share, GHS 350")).toBeVisible()
  await expect(button(page, "Change")).toHaveCount(0)
  await expect(button(page, "Buy Studio AI")).toHaveCount(0)

  await button(page, "Pay all that is left, GHS 350").click()
  await practise(page, "Pay")
  await expect(box(page, "Plan")).toContainText("Capstone Pro")
  await expect(box(page, "Plan")).toContainText(shownDay(until(32)))
  await expect(box(page, "Plan")).toContainText("Included")
  await expect(box(page, "Purchase")).toHaveCount(0)
  await expect(
    page.getByRole("link", { name: "Pro Cassava Washer Team" }).first()
  ).toBeVisible()
  await expect(page.getByRole("table", { name: "Payments" })).toContainText(
    "Yaw Tetteh"
  )

  await expect(page.getByRole("table", { name: "Payments" })).toContainText(
    "Capstone Pro, 32 weeks"
  )

  await button(page, "Add weeks").click()
  await long.getByRole("radio", { name: /16 weeks/ }).click()
  await expect(
    dialog.getByText(`Until ${shownDay(until(16, until(32)))}`, { exact: true })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(button(page, "Add weeks")).toBeFocused()
  await button(page, "Buy Studio AI").click()
  await expect(
    dialog.getByText(
      `Capstone Pro ends when this is paid. Its days until ${shownDay(until(32))} are not paid back.`
    )
  ).toBeVisible()

  await as(page, outside.email, path)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
})

test("a dialog that is refused shows the purchase somebody else started", async ({
  page,
  browser,
}) => {
  test.slow()

  const owner = await makePerson("Abla Mensah")
  const { path } = await makeWorkspace(owner.id, "Washer Team")
  const context = await browser.newContext()
  const other = await context.newPage()

  for (const each of [page, other]) {
    await signIn(each, owner.email)
    await each.goto(`${path}/plan`)
    await button(each, "Buy Capstone Pro").click()
  }

  const buy = async (each: Page, weeks: RegExp) => {
    // The only student is not asked who pays.
    await expect(dialogOf(each).getByText("How do you pay?")).toHaveCount(0)
    await dialogOf(each).getByRole("radio", { name: weeks }).click()
    await dialogOf(each).getByRole("button", { name: "Continue" }).click()
  }

  await buy(other, /16 weeks/)
  await expect(button(other, "Pay all that is left, GHS 400")).toBeFocused()
  await buy(page, /32 weeks/)
  await expect(
    dialogOf(page).getByText("A purchase was started already.")
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(box(page, "Purchase")).toContainText("Capstone Pro, 16 weeks")
  await expect(button(page, "Pay all that is left, GHS 400")).toBeFocused()
  await context.close()
})

for (const { how, end, message } of [
  {
    how: "paid",
    end: async (page: Page) => {
      await button(page, "Pay all that is left, GHS 400").click()
      await practise(page, "Pay")
      await expect(box(page, "Plan")).toContainText("Capstone Pro")
    },
    message: "This plan is paid already.",
  },
  {
    how: "cancelled",
    end: async (page: Page) => {
      await button(page, "Cancel purchase").click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Cancel purchase" })
        .click()
    },
    message: "This plan cannot be bought now.",
  },
]) {
  test(`why a payment was refused stays after somebody else ${how} the purchase`, async ({
    page,
    browser,
  }) => {
    test.slow()

    const owner = await makePerson("Abla Mensah")
    const member = await makePerson("Yaw Tetteh")
    const workspace = await makeWorkspace(owner.id, "Yam Slicer Team")
    const path = `${workspace.path}/plan`
    const dialog = dialogOf(page)

    await joinWorkspace(workspace.id, owner.id, member.id)
    await signIn(page, owner.email)
    await page.goto(path)
    await button(page, "Buy Capstone Pro").click()
    await dialog.getByRole("radio", { name: /16 weeks/ }).click()
    await dialog.getByRole("radio", { name: /One person pays/ }).click()
    await dialog.getByRole("button", { name: "Continue" }).click()
    await expect(dialog).toBeHidden()

    const context = await browser.newContext()
    const other = await context.newPage()
    const pay = button(other, "Pay all that is left, GHS 400")

    await signIn(other, member.email)
    await other.goto(path)
    await expect(pay).toBeVisible()

    await end(page)
    await expect(box(page, "Purchase")).toHaveCount(0)

    // The member's page is from before.
    await pay.click()
    await expect(box(other, "Purchase")).toHaveCount(0)
    await expect(pay).toHaveCount(0)
    await expect(
      other.getByRole("main").getByRole("alert").filter({ hasText: message })
    ).toBeInViewport({ ratio: 1 })
    await context.close()
  })
}

test("the greyed Start new project leads to the plans, and nothing is wider than a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })

  const leader = await makePerson("Kwame Ofori")
  const { workspace } = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(workspace.path)
  await page.getByRole("link", { name: "See plans" }).click()
  await expect(box(page, "Plan")).toContainText("1 of 1")
  expect(await sidewaysScroll(page)).toBe(0)

  await page
    .getByRole("radiogroup", { name: "Plan to show" })
    .getByRole("radio", { name: "Pro" })
    .click()
  await button(page, "Buy Capstone Pro").click()
  await expect(dialogOf(page)).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
})

test("a student picks a plan on Set up your account, and a lecturer is not asked", async ({
  page,
}) => {
  const person = await makePerson("Adjoa Darko", { setUp: false })

  await page.goto("/sign-in")
  await fillSignIn(page, person.email, PASSWORD)

  const plan = page.getByRole("radiogroup", { name: "Plan", exact: true })

  await expect(plan.getByRole("radio", { name: "Academy Free" })).toBeChecked()
  await page
    .getByRole("radio", { name: "Lecturer / Faculty Supervisor" })
    .click()
  await expect(plan).toHaveCount(0)
  await page
    .getByRole("radio", { name: "Student / Design Team Member" })
    .click()
  await plan.getByRole("radio", { name: "Capstone Pro" }).click()

  await page.getByLabel("Phone / WhatsApp").fill("+233 24 123 4567")
  await page
    .getByRole("combobox", { name: "University / Organization" })
    .click()
  await page.getByRole("option", { name: /^KNUST/ }).click()
  await page.getByRole("combobox", { name: "Engineering Department" }).click()
  await page.getByRole("option", { name: "Mechanical" }).click()
  await page.getByLabel("Workspace Name").fill("Washer Team")
  await page.getByRole("button", { name: "Create workspace" }).click()

  await expect(
    page.getByRole("dialog", { name: "Buy Capstone Pro" })
  ).toBeVisible({ timeout: 30_000 })
  await page.keyboard.press("Escape")
  await expect(box(page, "Plan")).toContainText("Academy Free")

  // The address no longer asks for the dialog.
  await page.reload()
  await expect(box(page, "Plan")).toBeVisible()
  await expect(dialogOf(page)).toHaveCount(0)
})
