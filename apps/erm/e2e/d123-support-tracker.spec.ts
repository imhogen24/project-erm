import { expect, test, type Page } from "@playwright/test"

import {
  addClientRequest,
  addRecord,
  giveRoles,
  handOver,
  makeClient,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { pickDate } from "./support/pick-date"

const DAY = 86_400_000

const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY).toISOString().slice(0, 10)

// A day as the sheet shows it, such as 10 Mar 2027.
const shown = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })

const FINAL_WEEK =
  "Is the support window approaching its final 7 days, triggering the D12.4 Final Operational Audit?"

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the PM logs the client's issues through the support window and closes the tracker in its last week", async ({
  page,
}) => {
  test.slow()

  const handedOver = daysAgo(25)
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const client = await makeClient()

  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(client.id, project.id, ["Client"])
  await addClientRequest(project.id, {
    organization_name: "Accra Meats Ltd",
    contact_person: "Ama Mensah",
    phone_number: "0244318075",
  })
  await handOver(project.id, handedOver)

  for (const tool of ["D10.6", "D11.5", "D12.1"]) {
    await addRecord(project.id, tool, "locked")
  }

  await addRecord(project.id, "D12.2", "locked", {
    payload: { operator: "Kojo Mensah" },
  })

  await signIn(page, pm.email)
  await page.goto(`/projects/${project.id}/tools/D12.3`, {
    waitUntil: "networkidle",
  })

  // Started on the handover, the client's contact and the PM; the window
  // ends 30 days on, which puts today in its last 7.
  await expect(
    page.getByRole("button", {
      name: "Support Window Start Date (Handover)",
    })
  ).toContainText(shown(handedOver))
  await expect(
    page.getByRole("status", { name: "Window End Date" })
  ).toHaveText(shown(daysAgo(-5)))
  await expect(page.getByLabel("Client Contact")).toHaveValue(
    "Ama Mensah, 0244318075"
  )
  await expect(page.getByLabel("IMHOGEN Support Lead")).toContainText(pm.name)
  await expect(page.getByRole("status", { name: FINAL_WEEK })).toHaveText("Yes")

  // A ticket, numbered by the app, resolved without its cause and fix.
  const tickets = page.getByRole("table", { name: "2.0 Issue resolution log" })

  await tickets.getByRole("button", { name: "Add row" }).click()
  await expect(tickets.getByText("TCK-01")).toBeVisible()
  await pickDate(page, "Date Reported, row 1", daysAgo(20))
  await tickets
    .getByLabel("Client Issue Description, row 1", { exact: true })
    .fill("Blade stops mid-cycle when slicing frozen cuts.")
  await choose(page, "Status, row 1", "Resolved")
  await page
    .getByLabel(
      "Did any tickets require a physical field-service visit or replacement of a D7 procured part?"
    )
    .fill("No")
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(page.getByText("Give the root cause")).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByText("Give the day it was closed")).toBeVisible()

  await tickets
    .getByLabel("IMHOGEN Diagnosis / Root Cause, row 1", { exact: true })
    .fill("Overload relay set below the motor's rated current.")
  await tickets
    .getByLabel("Resolution Action Taken, row 1", { exact: true })
    .fill("Reset the relay to 4.2 A by phone with the operator.")
  await pickDate(page, "Date Closed, row 1", daysAgo(19))

  // Started today, the window has weeks to run: 4.0 turns No and the tracker
  // can't close.
  await pickDate(page, "Support Window Start Date (Handover)", daysAgo(0))
  await expect(page.getByRole("status", { name: FINAL_WEEK })).toHaveText("No")
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(
    page.getByText(
      "The tracker closes in the last 7 days of the support window"
    )
  ).toBeVisible({ timeout: 30_000 })

  await pickDate(page, "Support Window Start Date (Handover)", handedOver)
  await expect(page.getByRole("status", { name: FINAL_WEEK })).toHaveText("Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()

  await page.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(page.getByText("Submitted and locked.")).toBeVisible({
    timeout: 30_000,
  })

  // The client reads it, and changes nothing.
  await page.context().clearCookies()
  await signIn(page, client.email)
  await page.goto(`/projects/${project.id}/tools/D12.3`, {
    waitUntil: "networkidle",
  })
  await expect(
    page.getByText("Blade stops mid-cycle when slicing frozen cuts.")
  ).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Submit", exact: true })
  ).toHaveCount(0)

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
