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

async function sign(page: Page, label: string, locked?: string) {
  await page.getByRole("button", { name: `Sign ${label}` }).click()
  await expect(
    locked
      ? page.getByRole("link", { name: `Locked: ${locked}` })
      : page.getByRole("button", { name: `Sign ${label}` })
  ).toBeVisible({ timeout: 30_000 })
}

test("an NCR decided as REWORK starts a rework order, which the WS completes, the QA signs the red tag off, and the LE approves into the next run", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])
  const ws = await makeQualified(`Daniel ${tag()}`, ["WS"])
  const technician = await makeQualified(`Joseph ${tag()}`, ["T"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(ws.id, project.id, ["WS"])
  await giveRoles(technician.id, project.id, ["T"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3", "D9.4"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  // The NCR the app raised for D9.4's failed base frame, submitted by the QA.
  await addRecord(project.id, "D9.5", "submitted", {
    payload: {
      ncrNumber: "IMHO-NCR-26-001",
      failedTool: "D9.4",
      failedCycle: 1,
      failedRef: "D9.4 · Run 1 · Item 3.1",
      failedLine: "3|Main Base Frame",
      dateRaised: "2027-07-05",
      raisedBy: qa.name,
      phase: "D9.4 Load & Function Test Report",
      item: "Main Base Frame",
      description: "Deflected 0.8 mm under 500 kg static load, 0.5 mm allowed",
      severity: "MAJOR",
      redTag: "Yes",
    },
  })

  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.5?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByLabel("Why did this failure occur?")
    .fill("The cross member was cut from 2 mm tube, not 3 mm")
  await choose(page, "Decision by Lead Engineer", "REWORK")
  await choose(
    page,
    "Has this been routed to the Shop Floor via a D9.6 Rework Order?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await sign(page, "Lead Engineer Signature", "Non-Conformance Report")

  // The lock started the rework order.
  await page.context().clearCookies()
  await signIn(page, ws.email)
  await page.goto(`/projects/${project.id}/tools/D9.6`, {
    waitUntil: "networkidle",
  })
  await expect(
    page.getByRole("link", { name: "Open IMHO-NCR-26-001" })
  ).toBeVisible()
  await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0)

  await page.goto(`/projects/${project.id}/tools/D9.6?cycle=1`, {
    waitUntil: "networkidle",
  })
  await choose(page, "Assigned Supervisor", ws.name)
  await page
    .getByLabel("Required Tools/Materials")
    .fill("Band saw, MIG welder, 3 mm square tube")
  await page.getByLabel("Allocated Rework Time (hours)").fill("4")
  await pickDate(
    page,
    "Date Rework Completed",
    new Date().toISOString().slice(0, 10)
  )
  await choose(page, "Executing Technician", technician.name)
  await choose(
    page,
    "Is the unit ready to return to Phase 9 QA Testing?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Sign Red Tag Removed? (QA)" })
  ).toHaveCount(0)

  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(
    page.getByText("Sign off as the Supervisor before submitting")
  ).toBeVisible({ timeout: 30_000 })

  await page.getByRole("button", { name: "Sign Supervisor Sign-off" }).click()
  await expect(page.getByText(/Signed by Daniel/)).toBeVisible({
    timeout: 30_000,
  })
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.6?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page.getByRole("button", { name: "Sign Red Tag Removed? (QA)" }).click()
  await expect(page.getByText(/Signed by Mavis/)).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.6?cycle=1`, {
    waitUntil: "networkidle",
  })
  await sign(page, "Lead Engineer Approval", "Rework Action Order")

  // The approval started D9.4's Run 2.
  await page.goto(`/projects/${project.id}/tools/D9.4`, {
    waitUntil: "networkidle",
  })
  await expect(page.getByRole("link", { name: "Open 2" })).toBeVisible()

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D9.6?cycle=1`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
