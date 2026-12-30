import { addStaff } from "@/server/staff/staff"

import {
  makePerson,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PAYMENTS = "/finance/payments"

const list = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true })

async function pick(page: Page, name: string, option: string) {
  await list(page, name).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("typing or choosing again before the list has followed keeps what was chosen", async ({
  page,
}) => {
  const finance = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, finance.email, "Finance"))
  await signIn(page, finance.email, "Vouchers")
  await page.goto(PAYMENTS)
  await expect(list(page, "State")).toHaveText("All")

  // Both start on All, so each has its name in view, also on a phone.
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })

    const search = page.getByRole("search", { name: "Filter payments" })

    await expect(search.getByText("For", { exact: true })).toBeVisible()
    await expect(search.getByText("State", { exact: true })).toBeVisible()
    expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
  }

  // Every page that is asked for from now on waits.
  const { promise: arrives, resolve: letThrough } =
    Promise.withResolvers<void>()

  await page.route(`**${PAYMENTS}?**`, async (route) => {
    await arrives
    await route.continue()
  })

  await pick(page, "State", "To refund")
  await expect(list(page, "State")).toHaveText("To refund")
  await pick(page, "For", "Projects")
  await page.getByRole("searchbox", { name: "Search payments" }).fill("Peeler")
  await expect(list(page, "State")).toHaveText("To refund")
  // The search is sent a moment after the last key, while the choices still wait.
  await page.waitForRequest((request) => request.url().includes("q=Peeler"))
  letThrough()

  await expect(page).toHaveURL(
    `${PAYMENTS}?q=Peeler&state=to_refund&for=projects`
  )
  await expect(list(page, "State")).toHaveText("To refund")
  await expect(list(page, "For")).toHaveText("Projects")
})
