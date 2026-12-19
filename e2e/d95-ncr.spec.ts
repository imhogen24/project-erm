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

const ROUTED = "Has this been routed to the Shop Floor via a D9.6 Rework Order?"

async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

test("the LE's approval of a failed run raises an NCR, which the QA completes and the LE decides", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  // D9.4's Run 1, submitted by the QA with the base frame failing.
  await addRecord(project.id, "D9.4", "submitted", {
    payload: {
      run: 1,
      testEngineer: qa.name,
      testDate: "2027-07-08",
      environment: "Test Bay 1",
      functionalTests: [
        {
          mechanism: "Emergency Stop",
          expected: "Blade stops within 2 seconds",
          observation: "Stopped in 1.4 seconds",
          status: "PASS",
        },
      ],
      loadTests: [
        {
          component: "Main Base Frame",
          appliedLoad: "500 kg static load",
          maxDeflection: 0.5,
          actualDeflection: 0.8,
          status: "FAIL",
        },
      ],
      passedAll: "No",
      ncrTagged: "Yes",
      testSignature: { signedBy: qa.id, signedAt: "2027-07-08T10:00:00Z" },
    },
  })

  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.4?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByRole("button", { name: "Sign Lead Engineer Approval" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Load & Function Test Report" })
  ).toBeVisible({ timeout: 30_000 })

  // The app raised one NCR for the failed line.
  await page.context().clearCookies()
  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.5`, {
    waitUntil: "networkidle",
  })
  await expect(
    page.getByRole("cell", { name: "D9.4 · Run 1 · Item 3.1" })
  ).toBeVisible()
  await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0)

  await page.goto(`/projects/${project.id}/tools/D9.5?cycle=1`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByLabel("Non-Conforming Item/Part")).toHaveValue(
    "Main Base Frame"
  )
  await choose(page, "Severity Level", "MAJOR")
  await choose(page, 'Red "DO NOT USE" Tag Applied?', "No")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText(
      'Apply the red "DO NOT USE" tag to a MAJOR part before submitting'
    )
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, 'Red "DO NOT USE" Tag Applied?', "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.5?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByLabel("Why did this failure occur?")
    .fill("The cross member was cut from 2 mm tube, not 3 mm")
  await choose(page, "Decision by Lead Engineer", "REWORK")
  await choose(page, ROUTED, "No")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page
    .getByRole("button", { name: "Sign Lead Engineer Signature" })
    .click()
  await expect(
    page.getByText("A fix goes to the shop floor on a D9.6: answer Yes")
  ).toBeVisible({ timeout: 30_000 })

  await choose(page, ROUTED, "Yes")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page
    .getByRole("button", { name: "Sign Lead Engineer Signature" })
    .click()
  await expect(
    page.getByRole("link", { name: "Locked: Non-Conformance Report" })
  ).toBeVisible({ timeout: 30_000 })

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
