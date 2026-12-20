import { expect, test } from "@playwright/test"

import {
  addRecord,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// The archive page (D10): one project on D10.3 and one handed over, read
// by CR and found by its request ID; the QA doesn't see the page.
test("CR reads each project in Workbook 10 on the archive page and finds one by its ID, and the QA does not see it", async ({
  page,
}) => {
  const working = await makeProject(`Meat Slicer ${tag()}`)
  const done = await makeProject(`Palm Press ${tag()}`)
  const cr = await makeQualified(`Efua ${tag()}`, ["CR"])
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])

  for (const tool of ["D9.8", "D10.1", "D10.2"]) {
    await addRecord(working.id, tool, "locked", {
      lockedAt: new Date("2027-07-01T09:00:00Z"),
    })
  }

  for (const [tool, day] of [
    ["D9.8", "2027-06-01"],
    ["D10.1", "2027-06-02"],
    ["D10.2", "2027-06-03"],
    ["D10.3", "2027-06-04"],
    ["D10.4", "2027-06-05"],
    ["D10.5", "2027-06-06"],
    ["D10.6", "2027-06-07"],
  ] as const) {
    await addRecord(done.id, tool, "locked", {
      lockedAt: new Date(`${day}T09:00:00Z`),
      payload: tool === "D10.6" ? { warrantyEnd: "2028-06-07" } : {},
    })
  }

  await signIn(page, cr.email)
  await page
    .getByRole("link", { name: "Archive", exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Master archival database" })
  ).toBeVisible({ timeout: 30_000 })

  const table = page.getByRole("table", { name: "Projects in documentation" })
  const row = (name: string) => table.getByRole("row").filter({ hasText: name })

  await expect(row(working.name)).toContainText(working.requestId)
  await expect(row(working.name)).toContainText(
    "D10.3 Final Technical Data Package Manifest"
  )
  await expect(row(done.name)).toContainText("Handed over")
  await expect(row(done.name)).toContainText("4 Jun 2027")
  await expect(row(done.name)).toContainText("7 Jun 2027")
  await expect(row(done.name)).toContainText("7 Jun 2028")

  await page
    .getByRole("searchbox", { name: "Search the archive" })
    .fill(done.requestId)
  await expect(row(working.name)).toHaveCount(0)
  await expect(row(done.name)).toBeVisible()

  // The menu's Archive goes back to the whole list and clears the box.
  await page
    .getByRole("link", { name: "Archive", exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(row(working.name)).toBeVisible()
  await expect(
    page.getByRole("searchbox", { name: "Search the archive" })
  ).toHaveValue("")

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("/archive", { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await page.context().clearCookies()
  await signIn(page, qa.email)
  await expect(
    page.getByRole("link", { name: "Archive", exact: true })
  ).toHaveCount(0)

  const response = await page.goto("/archive")

  expect(response?.status()).toBe(404)
})
