import { expect, test, type Locator, type Page } from "@playwright/test"

import {
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { pickDate } from "./support/pick-date"

async function choose(
  page: Page,
  within: Page | Locator,
  label: string,
  option: string
) {
  await within.getByLabel(label, { exact: label.includes(", row ") }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function submit(page: Page) {
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
}

test("the PM logs the lessons with several team members and the HE's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])
  const he = await makeQualified(`Yaw ${tag()}`, ["HE"])

  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(he.id, project.id, ["HE"])

  for (const tool of [
    "D7.7",
    "D8.6",
    "D9.7",
    "D9.8",
    "D10.1",
    "D10.2",
    "D10.3",
    "D10.4",
  ]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, pm.email)
  await page.goto(`/projects/${project.id}/tools/D10.5`, {
    waitUntil: "networkidle",
  })

  await expect(page.getByLabel("Lead Engineer")).toContainText(le.name)
  await pickDate(page, "Review Date", new Date().toISOString().slice(0, 10))

  // Several team members.
  await page.getByRole("button", { name: /^Team Members Present/ }).click()
  await page.getByRole("checkbox", { name: le.name }).click()
  await page.getByRole("checkbox", { name: he.name }).click()
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("list", { name: "Team Members Present picked" })
  ).toContainText(he.name)

  const assets = page.getByRole("table", {
    name: "2.0 Reusable asset extraction",
  })

  await assets.getByRole("button", { name: "Add row" }).click()
  await assets
    .getByLabel("Component / Sub-Assembly Description, row 1", { exact: true })
    .fill("Heavy Duty Conveyor Roller")
  await assets
    .getByLabel("Why is it highly reusable?, row 1", { exact: true })
    .fill("Standard bearing fit")
  await assets
    .getByLabel("New Internal Library Part #, row 1", { exact: true })
    .fill("IMHO-LIB-RLL-001")
  await choose(page, assets, "Extracted & Saved to Library?, row 1", "No")
  await choose(
    page,
    page,
    "Have the extracted assets been successfully added to the IMHOGEN Standard Parts Library?",
    "Yes"
  )
  await submit(page)
  await expect(
    page.getByText("Every asset must be saved to the library: Asset 2.1")
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, assets, "Extracted & Saved to Library?, row 1", "Yes")
  await submit(page)
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D10.5`, {
    waitUntil: "networkidle",
  })

  // A reader sees the picks, with nothing to change them.
  await expect(
    page.getByRole("list", { name: "Team Members Present picked" })
  ).toContainText(le.name)
  await expect(
    page.getByRole("button", { name: /^Team Members Present/ })
  ).toBeHidden()

  await page.getByRole("button", { name: "Sign Head of R&D Signature" }).click()
  await expect(
    page.getByRole("link", { name: "Locked: R&D Lessons Learned Log" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D10.5`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
