import { eq } from "drizzle-orm"
import { randomUUID } from "node:crypto"

import {
  closingCharges,
  closingPayments,
  projectDetails,
  vouchers,
} from "@/db/schema"
import { seedPaidFee } from "@/scripts/db/seed-paid-fee"
import { addStaff } from "@/server/staff/staff"
import { createVoucher } from "@/server/vouchers/save-voucher"

import {
  makeGroup,
  makePerson,
  makeStaff,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"

const DAY_MS = 24 * 60 * 60 * 1000

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const chip = (page: Page) => page.locator("main .status-chip").first()

async function as(page: Page, email: string, path: string, opens?: string) {
  await page.context().clearCookies()
  await signIn(page, email, opens)
  await page.goto(path)
}

async function newFinance() {
  const person = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, person.email, "Finance"))

  return person
}

// A voucher of a department of its own, which the project has picked.
async function giveVoucher(projectId: string, finance: { id: string }) {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  const group = await makeGroup(staff.id, {
    kind: "department",
    university: `University ${randomUUID().slice(0, 8)}`,
    department: "Mechanical",
    emailDomains: "university.example",
  })

  return withDatabase(async (database) => {
    await database
      .update(projectDetails)
      .set({
        groupId: group.id,
        groupName: null,
        teamKind: "university_course",
      })
      .where(eq(projectDetails.projectId, projectId))

    const { id } = await createVoucher({
      ctx: { database, actor: finance.id },
      input: {
        groupId: group.id,
        dialogId: randomUUID(),
        teams: "10",
        paymentReference: "BANK-1",
        paidOn: inDays(0),
        lastDay: inDays(200),
      },
    })

    const [voucher] = await database
      .select()
      .from(vouchers)
      .where(eq(vouchers.id, id))

    return { id, code: voucher!.code }
  })
}

const feeOf = (project: { path: string }) => `${project.path}/closing-fee`

test("a leader uses a voucher with the keyboard, and finance takes it back", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis()
  const finance = await newFinance()
  const voucher = await giveVoucher(project.id, finance)

  await signIn(page, leader.email)
  await page.goto(feeOf(project))
  await button(page, "Use a voucher").focus()
  await page.keyboard.press("Enter")

  const code = dialog(page).getByLabel("Voucher code")
  const send = dialog(page).getByRole("button", { name: "Use voucher" })

  await expect(code).toBeFocused()
  await send.click()
  await expect(dialog(page).getByText("Type the voucher code.")).toBeVisible()
  await expect(code).toHaveAttribute("aria-invalid", "true")

  await code.fill("AAAA-BBBB-CCCC")
  await expect(dialog(page).getByText("Type the voucher code.")).toHaveCount(0)
  await page.keyboard.press("Enter")

  const wrong = dialog(page).getByText(
    "This code does not work for this project. Check it with your department contact."
  )

  await expect(wrong).toBeVisible()
  await expect(code).toHaveAttribute("aria-invalid", "true")
  await expect(code).toBeFocused()

  // The message goes with the mistake.
  await code.fill(voucher.code.toLowerCase().replace(/(.{4})/g, "$1 "))
  await expect(wrong).toHaveCount(0)
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(chip(page)).toHaveText("Paid")
  await expect(chip(page)).toBeFocused()
  await expect(page.getByText(/^A voucher from Mechanical/)).toBeVisible()
  await expect(button(page, "Use a voucher")).toHaveCount(0)
  await expect(page.locator("main")).not.toContainText(voucher.code)

  await as(page, finance.email, `/finance/vouchers/${voucher.id}`, "Vouchers")
  await expect(page.locator("main")).toContainText("1 of 10")
  await page.getByRole("region", { name: "Teams" }).getByRole("link").click()
  await expect(page).toHaveURL(`/finance/payments/${project.id}`)
  await expect(button(page, "Refund the whole fee")).toHaveCount(0)
  await button(page, "Take the voucher back").click()
  await expect(dialog(page)).toContainText(
    "The department can use it for another team. The clean thesis is locked again, and the portfolio page stops being shared."
  )
  await dialog(page).getByLabel("Reason").fill("The wrong team used it")
  await dialog(page)
    .getByRole("button", { name: "Take the voucher back" })
    .click()
  await expect(dialog(page)).toBeHidden()
  await expect(chip(page)).toHaveText("Refunded")
  await expect(chip(page)).toBeFocused()

  await page.setViewportSize({ width: 375, height: 812 })
  await as(page, leader.email, feeOf(project))
  await expect(chip(page)).toHaveText("Refunded")
  await expect(button(page, "Start payment")).toBeVisible()
  await expect(button(page, "Use a voucher")).toBeVisible()
  await expect(page.locator("main")).not.toContainText("The wrong team")
  expect(await sidewaysScroll(page)).toBe(0)
})

test("finance refunds what was too much: it fails, is tried again, fails and is paid by hand", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis()
  const finance = await newFinance()
  const reference = `twice-${randomUUID()}`
  const paidAt = new Date()

  await withDatabase(async (database) => {
    await seedPaidFee(database, {
      projectId: project.id,
      payer: leader.id,
      paidAt,
    })

    const [payment] = await database
      .select()
      .from(closingPayments)
      .where(eq(closingPayments.projectId, project.id))

    await database.insert(closingCharges).values({
      reference,
      paidAt,
      paymentId: payment!.id,
      personId: leader.id,
      amount: 5000,
      state: "paid",
      counted: 0,
      tooMuch: 5000,
      currency: "GHS",
      method: "mobile_money",
      createdAt: paidAt,
      recordedAt: paidAt,
    })
  })

  await signIn(page, finance.email, "Vouchers")
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: "Payments" })
    .click()
  await page.getByRole("searchbox", { name: "Search payments" }).fill(reference)
  await expect(page).toHaveURL(`/finance/payments?q=${reference}`)
  await page.getByRole("combobox", { name: "State" }).click()
  await page.getByRole("option", { name: "To refund" }).click()
  await expect(page).toHaveURL(
    `/finance/payments?q=${reference}&state=to_refund`
  )

  const row = page.getByRole("table", { name: "Closing fees" })

  await expect(row).toContainText("GHS 250")
  await row.getByRole("link").click()
  await expect(page).toHaveURL(`/finance/payments/${project.id}`)

  const charges = page.getByRole("region", { name: "Charges" })

  await button(page, /^Refund GHS 50 to /).click()
  await expect(dialog(page)).toContainText("Refund GHS 50?")
  await dialog(page).getByRole("button", { name: "Refund GHS 50" }).click()
  await expect(dialog(page).getByText("Write a reason.")).toBeVisible()
  await dialog(page).getByLabel("Reason").fill("Paid twice by mistake")
  await expect(dialog(page).getByText("Write a reason.")).toHaveCount(0)
  await dialog(page).getByRole("button", { name: "Refund GHS 50" }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(charges).toContainText("On its way")

  // Its words stay on one line, inside the chip.
  expect(
    await charges
      .getByText("On its way", { exact: true })
      .evaluate((chip) => chip.scrollHeight - chip.clientHeight)
  ).toBe(0)
  await expect(charges.locator('[id^="refunds-"]:focus')).toHaveCount(1)

  // While it is on its way the whole fee waits.
  await button(page, "Refund the whole fee").click()
  await dialog(page).getByLabel("Reason").fill("All of it")
  await dialog(page)
    .getByRole("button", { name: "Refund the whole fee" })
    .click()
  await expect(
    dialog(page).getByText(
      "A refund is still on its way. Try again when it has arrived."
    )
  ).toBeVisible()
  await page.keyboard.press("Escape")

  const fail = async () => {
    await charges.getByRole("link", { name: "Practice refund" }).click()
    await button(page, "Refund fails").click()
    await expect(page).toHaveURL(`/finance/payments/${project.id}`)
    await expect(charges).toContainText("Failed")
  }

  await fail()
  await button(page, /^Try again to refund GHS 50/).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Try again" })
    .click()
  await expect(charges).toContainText("On its way")
  await expect(button(page, /^Try again to refund/)).toHaveCount(0)
  await fail()

  await button(page, /^Mark GHS 50 to .* as paid back$/).click()

  const mark = dialog(page).getByRole("button", { name: "Mark as paid back" })

  await mark.click()
  await expect(dialog(page).locator('[aria-invalid="true"]')).toHaveCount(3)
  await dialog(page).getByRole("combobox", { name: "How" }).click()
  await page.getByRole("option", { name: "Cash" }).click()
  await dialog(page).getByLabel("Reference").fill("CASH-7")
  await dialog(page).getByLabel("Paid back on").click()
  await page
    .locator("[data-slot=calendar] [data-today=true] button")
    .first()
    .click()
  // The calendar fades out over the form.
  await expect(page.locator("[data-slot=popover-content]")).toHaveCount(0)
  await expect(dialog(page).locator('[aria-invalid="true"]')).toHaveCount(0)
  await mark.click()
  await expect(dialog(page)).toBeHidden()
  await expect(charges).toContainText("Paid back by hand")
  await expect(charges).toContainText("Cash, CASH-7")
  await expect(chip(page)).toHaveText("Paid")

  await page.setViewportSize({ width: 375, height: 812 })
  await page.reload()
  await expect(charges).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
  await page.goto("/finance/payments?state=paid")
  await expect(row).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  await as(page, leader.email, feeOf(project))
  await expect(page.getByRole("region", { name: "Payments" })).toContainText(
    /GHS 50 refunded \d/
  )
})

test("refunding a whole fee locks it again, and nobody else finds Payments", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeThesis()
  const finance = await newFinance()
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await withDatabase((database) =>
    seedPaidFee(database, {
      projectId: project.id,
      payer: leader.id,
      paidAt: new Date(),
    })
  )

  for (const [email, opens] of [
    [leader.email, undefined],
    [supervisor.email, undefined],
    [staff.email, "Supervisors to confirm or replace"],
  ] as const) {
    for (const path of [
      "/finance/payments",
      `/finance/payments/${project.id}`,
    ]) {
      await as(page, email, path, opens)
      await expect(
        page.getByRole("heading", { name: "Page not found" })
      ).toBeVisible()
    }
  }

  await as(page, finance.email, `/finance/payments/${project.id}`, "Vouchers")
  await button(page, "Refund the whole fee").focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText("Refund the whole fee, GHS 200?")
  await expect(dialog(page)).toContainText(
    `It goes back to ${leader.name}, the way it was paid. The clean thesis is locked again, and the portfolio page stops being shared.`
  )
  await dialog(page).getByLabel("Reason").fill("They left the programme")
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(chip(page)).toHaveText("Refunded")
  await expect(chip(page)).toBeFocused()
  await expect(button(page, "Refund the whole fee")).toHaveCount(0)
  await expect(page.getByRole("region", { name: "History" })).toContainText(
    "They left the programme"
  )

  await as(page, leader.email, feeOf(project))
  await expect(chip(page)).toHaveText("Refunded")
  await expect(page.getByRole("region", { name: "Fee" })).toContainText(
    "GHS 200, "
  )
  await expect(page.locator("main")).not.toContainText("left the programme")
  await expect(button(page, "Start payment")).toBeVisible()
})
