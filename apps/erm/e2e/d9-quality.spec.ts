import { expect, test } from "@playwright/test"

import {
  addRecord,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"

// The quality page (D9): a project in testing whose visual check failed
// with its NCR still open, read by the QA; the WS doesn't see the page.
test("the QA reads each project in testing on the quality page, and the WS does not see it", async ({
  page,
}) => {
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])

  await addRecord(project.id, "D8.6", "locked")
  await addRecord(project.id, "D9.2", "locked", {
    payload: { checks: [{ item: "Weld Spatter", result: "Fail" }] },
  })
  await addRecord(project.id, "D9.5", "submitted", {
    payload: { failedTool: "D9.2", failedCycle: 1 },
  })

  await signIn(page, qa.email)
  await page
    .getByRole("link", { name: "Quality", exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Master QA database" })
  ).toBeVisible({ timeout: 30_000 })

  const row = page
    .getByRole("table", { name: "Projects in QA" })
    .getByRole("row")
    .filter({ hasText: project.name })

  await expect(row).toContainText(project.requestId)
  await expect(row).toContainText("Failed")
  await expect(row).toContainText("1 open / 1")
  await expect(row).toContainText("Not started")

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto("/quality", { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  await page.context().clearCookies()
  await signIn(page, ws.email)
  await expect(
    page.getByRole("link", { name: "Quality", exact: true })
  ).toHaveCount(0)

  const response = await page.goto("/quality")

  expect(response?.status()).toBe(404)
})
