import { expect, test } from "./support/test"

import {
  addRecord,
  giveRoles,
  lockEarlierTools,
  makePerson,
  makeProject,
  signIn,
  tag,
} from "./support/data"

const NAME = "Assigned Reviewer, row 1"

// A D1.9 with only the first reviewer's name missing.
async function setUp() {
  const project = await makeProject(`Boiler ${tag()}`)
  const om = await makePerson(`Kwabena ${tag()}`)

  await giveRoles(om.id, project.id, ["OM"])

  for (const toolId of [
    "D1.1",
    "D1.2",
    "D1.3",
    "D1.5",
    "D1.6",
    "D1.7",
    "D1.8",
  ]) {
    await addRecord(project.id, toolId, "locked")
  }

  await addRecord(project.id, "D1.4", "locked", {
    payload: { deliveryStatus: "Delivered" },
  })

  return { project, om }
}

test("after a refused Submit on a phone the first marked cell is in view, with the focus", async ({
  page,
}) => {
  test.slow()

  const { project, om } = await setUp()

  await page.setViewportSize({ width: 375, height: 700 })
  await signIn(page, om.email)
  await page.goto(`/projects/${project.id}/tools/D1.9`, {
    waitUntil: "networkidle",
  })

  await page
    .getByLabel("Primary Review Objective")
    .fill("Check the request is realistic.")
  await page.getByLabel("Priority Level").click()
  await page.getByRole("option", { name: "High" }).click()

  for (const row of [1, 2, 3, 4]) {
    if (row > 1) {
      await page
        .getByLabel(`Assigned Reviewer, row ${row}`, { exact: true })
        .fill("Kwesi Appiah")
    }

    await page
      .getByLabel(`Specific Focus / Question for Reviewer, row ${row}`, {
        exact: true,
      })
      .fill("Is it feasible?")
    await page.getByLabel(`Status, row ${row}`, { exact: true }).click()
    await page.getByRole("option", { name: "Passed" }).click()
  }

  const submit = page.getByRole("button", { name: "Submit for approval" })
  const missing = page.getByLabel(NAME, { exact: true })
  const message = page.locator("#reviews-0-reviewer-error")

  await submit.scrollIntoViewIfNeeded()
  await expect(missing).not.toBeInViewport()
  await submit.click()

  await expect(missing).toBeFocused()
  await expect(missing).toBeInViewport({ ratio: 1 })
  await expect(message).toHaveText("Required")
  await expect(message).toBeInViewport()

  // Put right, the mark goes and Submit works.
  await page.keyboard.type("Kwesi Appiah")
  await expect(message).toHaveCount(0)
  await submit.click()
  await expect(page.getByText("Submitted.")).toBeVisible()
})

test("a Submit refused by the save before it brings the marked cell into view too", async ({
  page,
}) => {
  const project = await makeProject(`Rice Mill ${tag()}`)
  const le = await makePerson(`Kojo ${tag()}`)

  await giveRoles(le.id, project.id, ["LE"])
  await lockEarlierTools(project.id)

  for (const toolId of ["D1.8", "D1.9", "D1.10", "D1.11", "D1.12", "D1.13"]) {
    await addRecord(project.id, toolId, "locked")
  }

  await page.setViewportSize({ width: 375, height: 700 })
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D1.14`, {
    waitUntil: "networkidle",
  })

  const rate = page.getByLabel("Applied Rate (%), row 1", { exact: true })
  const submit = page.getByRole("button", { name: "Submit for approval" })

  // No draft is saved with a rate over 100%.
  await rate.fill("150")
  await expect(page.getByText(/^Not saved: /)).toBeVisible()
  await expect(rate).toHaveAttribute("aria-invalid", "true")

  await submit.scrollIntoViewIfNeeded()
  await expect(rate).not.toBeInViewport()
  await submit.click()

  await expect(rate).toBeFocused()
  await expect(rate).toBeInViewport({ ratio: 1 })
  await expect(rate).toHaveAttribute("aria-invalid", "true")

  await rate.fill("15")
  await expect(rate).not.toHaveAttribute("aria-invalid", "true")
  await expect(page.getByText("✓ Saved")).toBeVisible()
})
