import { expect, test } from "@playwright/test"

import {
  addRecord,
  handOver,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// One clock for the whole test, so a run across midnight checks the days
// it set up.
const now = new Date()

const today = now.toISOString().slice(0, 10)

const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)

const shown = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))

const waybill = (target: string) => ({
  dispatchDate: daysAgo(6),
  dispatchTime: "07:30",
  targetDate: target,
  vehicleRegistration: "GR-4512-26",
  driverName: "Kwame Asante",
  driverPhone: "0201234567",
})

// The delivery page (D11): a machine past its target with nothing arrived,
// in red, and one handed over with its final billing authorized, read by
// the LO; the QA doesn't see the page.
test("the LO reads each delivery from dispatch to final billing, an overdue target in red, and the QA does not see the page", async ({
  page,
}) => {
  test.slow()

  const late = await makeProject(`Meat Slicer ${tag()}`)
  const done = await makeProject(`Palm Press ${tag()}`)
  const lo = await makeQualified(`Comfort ${tag()}`, ["LO"])
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])

  for (const project of [late, done]) {
    await addRecord(project.id, "D9.8", "locked", { lockedAt: now })
  }

  await addRecord(late.id, "D11.1", "locked", {
    payload: waybill(daysAgo(2)),
    lockedAt: now,
  })

  await addRecord(done.id, "D11.1", "locked", {
    payload: waybill(daysAgo(4)),
    lockedAt: now,
  })

  for (const tool of ["D11.2", "D11.3", "D11.4", "D11.5"]) {
    await addRecord(done.id, tool, "locked", { lockedAt: now })
  }

  await handOver(done.id, daysAgo(1))

  await signIn(page, lo.email)
  await page
    .getByRole("link", { name: "Delivery", exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Master delivery database" })
  ).toBeVisible({ timeout: 30_000 })

  const table = page.getByRole("table", { name: "Deliveries" })
  const row = (name: string) => table.getByRole("row").filter({ hasText: name })

  await expect(row(late.name)).toContainText(late.requestId)
  await expect(row(late.name)).toContainText(shown(daysAgo(6)))
  await expect(row(late.name)).toContainText("GR-4512-26")
  await expect(row(late.name)).toContainText("Kwame Asante, 0201234567")
  await expect(row(late.name)).toContainText("Not started")
  await expect(
    row(late.name).getByText(shown(daysAgo(2)), { exact: true })
  ).toHaveClass(/text-destructive/)

  await expect(row(done.name)).toContainText("Intact")
  await expect(row(done.name)).toContainText("Accepted")
  await expect(row(done.name)).toContainText(shown(daysAgo(1)))
  await expect(row(done.name)).toContainText(`Authorized ${shown(today)}`)
  await expect(
    row(done.name).getByText(shown(daysAgo(4)), { exact: true })
  ).not.toHaveClass(/text-destructive/)

  // The project ID opens the project's Workbook 11.
  await row(late.name).getByRole("link", { name: late.requestId }).click()
  await expect(page).toHaveURL(new RegExp(`/projects/${late.id}#wb11$`))

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("/delivery", { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await page.context().clearCookies()
  await signIn(page, qa.email)
  await expect(
    page.getByRole("link", { name: "Delivery", exact: true })
  ).toHaveCount(0)

  const response = await page.goto("/delivery")

  expect(response?.status()).toBe(404)
})
