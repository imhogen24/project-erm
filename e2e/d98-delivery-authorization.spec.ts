import { expect, test, type Page } from "@playwright/test"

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

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the QA hands the certified unit over for delivery and the PM signs it out", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const pm = await makeQualified(`Ama ${tag()}`, ["PM"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(pm.id, project.id, ["PM"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3", "D9.4", "D9.7"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.8`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByLabel("Receiving PM")).toContainText(pm.name)
  await choose(
    page,
    "Is the D9.7 Final QA Release Certificate physically attached to the machine?",
    "Yes"
  )
  await choose(
    page,
    "Is the machine securely palletized/crated for transport?",
    "No"
  )
  await pickDate(
    page,
    "Target Delivery / Handover Date",
    new Date().toISOString().slice(0, 10)
  )
  await page
    .getByLabel("Delivery Location / Client Site")
    .fill("Kumasi Meat Market, Stall 14")
  await choose(
    page,
    "Is Phase 9 (Testing) officially closed, and is the project moving to Phase 10 (Client Handover)?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText("Crate the machine for transport first")
  ).toBeVisible({ timeout: 30_000 })

  await choose(
    page,
    "Is the machine securely palletized/crated for transport?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, pm.email)
  await page.goto(`/projects/${project.id}/tools/D9.8`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Project Manager Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Delivery Authorization Notice" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D9.8`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
