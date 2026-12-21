import { expect, test, type Locator, type Page } from "@playwright/test"

import {
  addClientRequest,
  addRecord,
  giveRoles,
  makeProject,
  makeQualified,
  sidewaysScroll,
  signIn,
  tag,
} from "./support/data"
import { standInForUploadThing } from "./support/upload-thing"

async function choose(
  page: Page,
  table: Locator,
  label: string,
  option: string
) {
  await table.getByLabel(label, { exact: true }).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

// Draws a stroke across a signing pad, as a finger would.
async function drawOn(page: Page, signature: string) {
  const pad = page.getByRole("img", { name: `${signature} pad` })
  const box = (await pad.boundingBox())!

  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.down()

  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(
      box.x + 20 + step * 25,
      box.y + box.height / 2 + (step % 2 ? -20 : 20)
    )
  }

  await page.mouse.up()
}

// Signed on the LFE's screen by whoever the pad starts on.
async function signOnSite(page: Page, signature: string, name: string) {
  await page.getByRole("button", { name: `Sign ${signature}` }).click()

  const pad = page.getByRole("dialog", { name: signature })

  await expect(pad.getByLabel("Name")).toHaveValue(name)
  await drawOn(page, signature)
  await pad.getByRole("button", { name: "Save signature" }).click()
  await expect(
    page.getByRole("img", { name: `${signature}, as drawn` })
  ).toBeVisible({ timeout: 30_000 })
}

const KOJO = "Kojo Mensah"

test("the LFE assesses an operator from D11.3, both sign on site once every task passes, and submitting locks it", async ({
  page,
}) => {
  test.slow()

  const today = new Date().toISOString().slice(0, 10)
  const project = await makeProject(`Meat Slicer ${tag()}`)
  const lfe = await makeQualified(`Prince ${tag()}`, ["LFE"])

  await giveRoles(lfe.id, project.id, ["LFE"])
  await addClientRequest(project.id, {
    organization_name: "Accra Meats Ltd",
    contact_person: "Ama Mensah",
  })

  for (const tool of ["D10.6", "D11.5"]) {
    await addRecord(project.id, tool, "locked")
  }

  await addRecord(project.id, "D11.3", "locked", {
    payload: {
      operators: [
        { operatorName: KOJO, jobTitle: "Machine Operator" },
        { operatorName: "Akua Boateng", jobTitle: "Line Supervisor" },
      ],
    },
  })
  await addRecord(project.id, "D12.1", "locked", {
    payload: { scheduledDate: today },
  })

  await standInForUploadThing(page, lfe.id, {
    projectId: project.id,
    contentType: "image/png",
  })

  await signIn(page, lfe.email)
  await page.goto(`/projects/${project.id}/tools/D12.2`, {
    waitUntil: "networkidle",
  })

  // New assessment asks which of D11.3's operators.
  await page.getByRole("button", { name: "New assessment" }).click()
  await page.getByLabel("Operator").click()
  await expect(
    page.getByRole("option", { name: "Akua Boateng", exact: true })
  ).toBeVisible()
  await page.getByRole("option", { name: KOJO, exact: true }).click()
  await page.getByRole("button", { name: "Raise assessment" }).click()
  await expect(page).toHaveURL(/\?cycle=1$/)

  // Started on the LFE, the operator and their title, and the four tasks.
  await expect(page.getByLabel("Evaluating Engineer")).toContainText(lfe.name)
  await expect(page.getByLabel("Operator Name")).toHaveValue(KOJO)
  await expect(page.getByLabel("Job Title")).toHaveValue("Machine Operator")
  await expect(page.getByText("Accra Meats Ltd")).toBeVisible()

  const tasks = page.getByRole("table", { name: "Tasks evaluated" })

  await expect(
    tasks.getByLabel("Task Evaluated, row 4", { exact: true })
  ).toHaveValue("4. Identify 3 primary grease/lube points.")

  for (const row of [1, 2, 3, 4]) {
    await tasks
      .getByLabel(`Observation by Engineer, row ${row}`, { exact: true })
      .fill("Done without help.")
    await tasks
      .getByLabel(`Operator Initials, row ${row}`, { exact: true })
      .fill("KM")
    await choose(
      page,
      tasks,
      `Status, row ${row}`,
      row === 2 ? "Needs Retraining" : "Pass"
    )
  }

  await expect(page.getByText("✓ Saved")).toBeVisible()

  // A task at Needs Retraining keeps the pad shut.
  await page.getByRole("button", { name: "Sign Operator Signature" }).click()
  await expect(
    page.getByText("Every task must be at Pass before signing")
  ).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("dialog")).toBeHidden()

  await choose(page, tasks, "Status, row 2", "Pass")
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await signOnSite(page, "Operator Signature", KOJO)

  // Changing a task afterwards clears the operator's signature.
  await tasks
    .getByLabel("Observation by Engineer, row 1", { exact: true })
    .fill("Cleared every fault.")
  await expect(
    page.getByRole("button", { name: "Sign Operator Signature" })
  ).toBeVisible({ timeout: 30_000 })

  // Signed only once the edit is saved, so the pad signs what is shown.
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await page.waitForLoadState("networkidle")
  await signOnSite(page, "Operator Signature", KOJO)
  await page.waitForLoadState("networkidle")
  await signOnSite(page, "Client Manager Signature", "Ama Mensah")

  await page.getByRole("button", { name: "Submit", exact: true }).click()
  await expect(page.getByText("Submitted and locked.")).toBeVisible({
    timeout: 30_000,
  })

  // The list shows the operator with their result.
  await page.goto(`/projects/${project.id}/tools/D12.2`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByText("4 of 4 Pass")).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.reload({ waitUntil: "networkidle" })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
