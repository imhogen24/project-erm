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

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function fillCell(table: Locator, label: string, text: string) {
  await table.getByLabel(label, { exact: true }).fill(text)
}

// One clock for the whole test.
const now = new Date()

const day = (offset: number) =>
  new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10)

test("the LFE plans the operator training from the sheet's modules, and the PM's signature locks it", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const lfe = await makeQualified(`Prince ${tag()}`, ["LFE"])
  const pm = await makeQualified(`Abena ${tag()}`, ["PM"])

  await giveRoles(lfe.id, project.id, ["LFE"])
  await giveRoles(pm.id, project.id, ["PM"])

  await addRecord(project.id, "D11.1", "locked", {
    payload: { deliveryAddress: "Plot 12, Kumasi Industrial Area" },
  })

  for (const tool of ["D10.6", "D11.5"]) {
    await addRecord(project.id, tool, "locked")
  }

  await signIn(page, lfe.email)
  await page.goto(`/projects/${project.id}/tools/D12.1`, {
    waitUntil: "networkidle",
  })

  // Started on the LFE, D11.1's address and the sheet's four modules.
  await expect(page.getByLabel("Lead Trainer (IMHOGEN)")).toContainText(
    lfe.name
  )
  await expect(page.getByLabel("Client Site Location")).toHaveValue(
    "Plot 12, Kumasi Industrial Area"
  )

  const modules = page.getByRole("table", {
    name: "2.0 Training modules & curriculum",
  })

  await expect(modules).toContainText("Safety & Hazards")
  await expect(modules).toContainText("Basic Maintenance")
  await expect(
    modules.getByLabel("Key Topics to Cover (From User Manual), row 1", {
      exact: true,
    })
  ).toHaveValue("E-Stops, Pinch Points, PPE Requirements, Lockout/Tagout.")

  await page
    .getByLabel("Target Audience")
    .fill("Machine Operators & Floor Managers")

  for (const row of [1, 2, 3, 4]) {
    await fillCell(modules, `Estimated Duration, row ${row}`, "30 Mins")
    await fillCell(modules, `Preparation Required, row ${row}`, "None")
  }

  // A module the LFE adds is named by them.
  await modules.getByRole("button", { name: "Add row" }).click()
  await fillCell(modules, "Module Name, row 5", "Emergency Recovery")
  await fillCell(
    modules,
    "Key Topics to Cover (From User Manual), row 5",
    "Clearing a jam."
  )
  await fillCell(modules, "Estimated Duration, row 5", "15 Mins")
  await fillCell(modules, "Preparation Required, row 5", "None")

  await choose(
    page,
    "Has the client formally agreed to this syllabus and confirmed the availability of their operators?",
    "No"
  )
  await pickDate(page, "Scheduled Date", day(7))
  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A No holds the submit back.
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(
    page.getByText(
      "Answer Yes once the client has agreed to the syllabus and their operators are free"
    )
  ).toBeVisible({ timeout: 30_000 })

  await choose(
    page,
    "Has the client formally agreed to this syllabus and confirmed the availability of their operators?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: "Submit for approval" }).click()
  await expect(page.getByText("Submitted.")).toBeVisible({ timeout: 30_000 })

  // The PM signs, which locks it.
  await page.context().clearCookies()
  await signIn(page, pm.email)
  await page.goto(`/projects/${project.id}/tools/D12.1`, {
    waitUntil: "networkidle",
  })
  await expect(modules).toContainText("Emergency Recovery")
  await page
    .getByRole("button", { name: "Sign Project Manager Signature" })
    .click()
  await expect(
    page.getByRole("link", {
      name: "Locked: Operator Training Syllabus & Schedule",
    })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
