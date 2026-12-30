import {
  joinProject,
  makePerson,
  makeReadyProject,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { practise } from "./support/practice"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"
import { giveVoucher, newFinance } from "./support/vouchers"

const NOT_THROUGH =
  "The payment did not go through. Nothing was taken by Academy. Try again."

const CHECKING =
  "We are checking your payment. This page updates when it arrives."

const PAY = "Pay all that is left, GHS 200"

const ONE_PAYS = "One person pays it all"

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const chip = (page: Page) => page.locator("main .status-chip").first()

const feeLink = (page: Page) =>
  page.getByRole("link", { name: "Closing fee", exact: true })

// A project whose last phase is open, with a second student and an observer.
async function makeTeam() {
  const made = await makeThesis({
    "CH-02": { sections: [{ heading: "Summary", text: "It works." }] },
  })

  const { project, leader } = made
  const member = await makePerson("Maame Asiedu")
  const observer = await makePerson("Ama Observer", { persona: "lecturer" })

  await joinProject(project.id, leader, member, "student")
  await joinProject(project.id, leader, observer, "observer")

  return { ...made, member, observer, fee: `${project.path}/closing-fee` }
}

async function as(page: Page, email: string, path: string) {
  await page.context().clearCookies()
  await signIn(page, email)
  await page.goto(path)
}

test("the leader starts the payment, another student fails, waits and pays, and the last phase follows", async ({
  page,
}) => {
  test.slow()

  const { project, leader, member, supervisor, observer, fee } =
    await makeTeam()

  // The last phase leads to the page from the day it opens.
  await signIn(page, member.email)
  await page.goto(`${project.path}/phases/02G`)
  await expect(
    page.getByText("The closing fee is not settled yet.")
  ).toHaveCount(1)
  await page.getByRole("link", { name: "Open Closing fee" }).click()
  await expect(
    page.getByRole("heading", { name: "Closing fee", exact: true })
  ).toBeVisible()
  await expect(chip(page)).toHaveText("Not paid")
  await expect(page.getByText("No payments yet")).toBeVisible()
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)

  // With the keyboard alone.
  await as(page, leader.email, fee)
  await button(page, "Start payment").focus()
  await page.keyboard.press("Enter")

  const question = page.getByRole("dialog")

  await question.getByRole("radio", { name: ONE_PAYS }).focus()
  await page.keyboard.press("Space")
  await question.getByRole("button", { name: "Continue" }).focus()
  await page.keyboard.press("Enter")
  await expect(question).toBeHidden()
  await expect(button(page, PAY)).toBeFocused()
  await expect(button(page, "Start payment")).toHaveCount(0)

  await as(page, member.email, fee)
  await button(page, PAY).focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("heading", { name: "Practice payment" })
  ).toBeVisible()

  const practice = page.url()

  await practise(page, "Fail")
  await expect(page.getByText(NOT_THROUGH)).toBeVisible()
  await expect(button(page, PAY)).toBeVisible()

  // The next try takes the message of the last one away.
  await button(page, PAY).click()
  await practise(page, "Leave it")
  await expect(page.getByText(CHECKING).filter({ visible: true })).toBeVisible()
  await expect(page.getByText(NOT_THROUGH)).toHaveCount(0)
  await expect(chip(page)).toHaveText("Not paid")

  await button(page, PAY).click()
  await practise(page, "Pay")
  await expect(chip(page)).toHaveText("Paid")
  await expect(page.getByText(CHECKING)).toHaveCount(0)
  await expect(button(page, PAY)).toHaveCount(0)

  const payments = page.getByRole("table", { name: "Payments" })

  await expect(payments).toContainText("Maame Asiedu")
  await expect(payments).toContainText("Mobile Money")
  await expect(payments).toContainText("GHS 200")

  // Nobody else has the practice page of a payment.
  await as(page, leader.email, practice)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()

  await as(page, supervisor.email, `${project.path}/phases/02G`)
  await expect(
    page.getByRole("heading", { name: "P7 Thesis and closing" })
  ).toBeVisible()
  await expect(
    page.getByText("The closing fee is not settled yet.")
  ).toHaveCount(0)
  await feeLink(page).first().click()
  await expect(payments).toBeVisible()
  await expect(page.locator("main").getByRole("button")).toHaveCount(0)

  await as(page, observer.email, fee)
  await expect(chip(page)).toHaveText("Paid")
  await expect(page.getByRole("region", { name: "Fee" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Payments" })).toHaveCount(0)
})

test("a payment that is on its way arrives on the open page, and a stale button says that the fee is paid", async ({
  page,
  browser,
}) => {
  test.slow()

  const { leader, member, fee } = await makeTeam()

  await signIn(page, leader.email)
  await page.goto(fee)
  await button(page, "Start payment").click()
  await page.getByRole("radio", { name: ONE_PAYS }).click()
  await button(page, "Continue").click()
  await expect(button(page, PAY)).toBeVisible()

  const other = await (await browser.newContext()).newPage()

  await signIn(other, member.email)
  await other.goto(fee)
  await button(other, PAY).click()
  await other.waitForURL("**/practice-payment/**")

  const practice = other.url()

  await practise(other, "Leave it")
  await expect(
    other.getByText(CHECKING).filter({ visible: true })
  ).toBeVisible()

  // Approved on the phone, while the page waits.
  const phone = await other.context().newPage()

  await phone.goto(practice)
  await phone.route("**/closing-fee/charges/**", (route) => route.abort())
  await practise(phone, "Pay")
  await expect(chip(other)).toHaveText("Paid", { timeout: 20_000 })
  await expect(other.getByText(CHECKING)).toHaveCount(0)

  // The leader's page is from before.
  await button(page, PAY).click()
  await expect(page.getByText("The closing fee is paid already.")).toBeVisible()
  await expect(chip(page)).toHaveText("Paid")
  await expect(button(page, PAY)).toHaveCount(0)
  await expect(page.getByText("The closing fee is paid already.")).toBeVisible()
  await other.context().close()
})

test("why a payment was refused stays after a voucher took its panel away", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, member, fee } = await makeTeam()
  const voucher = await giveVoucher(project.id, await newFinance())

  await signIn(page, leader.email)
  await page.goto(fee)
  await button(page, "Start payment").click()
  await page.getByRole("radio", { name: ONE_PAYS }).click()
  await button(page, "Continue").click()
  await expect(button(page, PAY)).toBeVisible()

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  })

  const other = await context.newPage()

  await signIn(other, member.email)
  await other.goto(fee)
  await expect(button(other, PAY)).toBeVisible()

  await button(page, "Use a voucher").click()
  await page.getByLabel("Voucher code").fill(voucher.code)
  await button(page, "Use voucher").click()
  await expect(chip(page)).toHaveText("Paid")

  // The other student's page is from before.
  await button(other, PAY).click()
  await expect(other.getByText(/^A voucher from Mechanical/)).toBeVisible()
  await expect(button(other, PAY)).toHaveCount(0)

  const refusal = other
    .getByRole("main")
    .getByRole("alert")
    .filter({ hasText: "The closing fee is paid already." })

  await expect(refusal).toBeInViewport({ ratio: 1 })
  await context.close()
})

test("a student alone on the team is only asked whether to start", async ({
  page,
}) => {
  const { project, leader } = await makeThesis()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/closing-fee`)
  await button(page, "Start payment").click()

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText("Start the payment of GHS 200?")
  await expect(question).toContainText(
    "Any student on the team can then pay it."
  )
  await question.getByRole("button", { name: "Start payment" }).click()
  await expect(question).toBeHidden()
  await expect(button(page, PAY)).toBeFocused()
  await expect(button(page, "Change")).toHaveCount(0)
})

test("a phone shows it without scrolling sideways, and before the last phase there is no page", async ({
  page,
}) => {
  const { leader, fee } = await makeTeam()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(fee)
  await expect(button(page, "Start payment")).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  const early = await makeReadyProject()

  await page.setViewportSize({ width: 1280, height: 900 })
  await as(page, early.leader.email, early.project.path)
  await expect(page.getByRole("link", { name: "Limits" }).first()).toBeVisible()
  await expect(feeLink(page)).toHaveCount(0)
  await page.goto(`${early.project.path}/closing-fee`)
  await expect(
    page.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
})
