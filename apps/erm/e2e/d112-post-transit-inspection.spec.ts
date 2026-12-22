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

test("the IO logs a damaged point, which holds submit until it is Intact, and the QA's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const io = await makeQualified(`Kofi ${tag()}`, ["IO"])
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])
  const engineer = await makeQualified(`Yaw ${tag()}`, ["LFE"])

  await giveRoles(io.id, project.id, ["IO"])
  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(pm.id, project.id, ["PM"])
  await giveRoles(engineer.id, project.id, ["LFE"])

  // The machine left on 10 Jan 2027 at 09:00.
  for (const tool of ["D7.7", "D8.6", "D9.7", "D9.8"]) {
    await addRecord(project.id, tool, "locked")
  }

  await addRecord(project.id, "D11.1", "locked", {
    payload: { dispatchDate: "2027-01-10", dispatchTime: "09:00" },
  })

  const path = `/projects/${project.id}/tools/D11.2`

  await signIn(page, io.email)
  await page.goto(path, { waitUntil: "networkidle" })

  await expect(page.getByLabel("Inspecting Field Engineer")).toContainText(
    engineer.name
  )

  const damage = page.getByRole("table", {
    name: "2.0 Transit damage assessment",
  })

  await expect(
    damage.getByLabel("Inspection Point, row 4", { exact: true })
  ).toHaveValue("Cables and Routing")
  await expect(damage.getByRole("button", { name: "Add row" })).toHaveCount(0)

  // Arrived the day before it left: refused.
  await pickDate(page, "Arrival Date", "2027-01-09")
  await page.getByLabel("Arrival Time").fill("15:00")

  for (const row of [1, 2, 3, 4]) {
    await choose(page, damage, `Status, row ${row}`, "Intact")
  }

  await choose(page, damage, "Status, row 2", "Damaged")
  await damage
    .getByLabel("Description of Damage (If any), row 2", { exact: true })
    .fill("Scratch on the left panel from a strap")
  await damage
    .getByLabel("Action Required, row 2", { exact: true })
    .fill("Touch-up paint on site")

  await choose(
    page,
    page,
    "Did the equipment arrive with all components listed on the Waybill (D11.1)?",
    "Yes"
  )
  await choose(
    page,
    page,
    "Is the unit physically cleared to be moved to the final installation position?",
    "Yes"
  )

  await submit(page)
  await expect(page.getByText(/Every point must be Intact/)).toBeVisible({
    timeout: 30_000,
  })

  // Fixed on site: Intact again, the description kept.
  await choose(page, damage, "Status, row 2", "Intact")
  await submit(page)
  await expect(
    page.getByText("Must be on or after the dispatch date, 10 Jan 2027")
  ).toBeVisible({ timeout: 30_000 })

  await pickDate(page, "Arrival Date", "2027-01-10")
  await submit(page)
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, qa.email)
  await page.goto(path, { waitUntil: "networkidle" })
  await expect(
    page.getByText("Scratch on the left panel from a strap")
  ).toBeVisible()
  await page
    .getByRole("button", { name: "Sign Field Engineer Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Post-Transit Inspection Log" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(path, { waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
