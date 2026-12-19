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
  ).toHaveCount(locked ? 1 : 0, { timeout: 30_000 })
}

test("the release certificate is refused while an NCR is open, then the QA, LE and HE sign it into a lock", async ({
  page,
}) => {
  test.slow()

  const project = await makeProject(`Meat Slicer ${tag()}`)
  const qa = await makeQualified(`Mavis ${tag()}`, ["QA"])
  const le = await makeQualified(`Kojo ${tag()}`, ["LE"])
  const he = await makeQualified(`Kwesi ${tag()}`, ["HE"])

  await giveRoles(qa.id, project.id, ["QA"])
  await giveRoles(le.id, project.id, ["LE"])
  await giveRoles(he.id, project.id, ["HE"])

  for (const tool of ["D7.7", "D8.6", "D9.1", "D9.2", "D9.3", "D9.4"]) {
    await addRecord(project.id, tool, "locked", { payload: { run: 1 } })
  }

  // An NCR the QA raised, still with the LE.
  await addRecord(project.id, "D9.5", "submitted", {
    payload: {
      ncrNumber: "IMHO-NCR-26-001",
      failedTool: "D9.2",
      failedCycle: 1,
      failedRef: "D9.2 · Run 1 · Item 2.2",
      failedLine: "2|Weld Spatter & Slag Removal",
      dateRaised: "2027-07-03",
      raisedBy: qa.name,
      phase: "D9.2 Visual Inspection Log",
      item: "Weld Spatter & Slag Removal",
      description: "Spatter under the hopper seam",
      severity: "MINOR",
      redTag: "No",
    },
  })

  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  // Each inspection's run passed, and opens its PDF.
  await expect(page.getByRole("cell", { name: "PASS" }).first()).toBeVisible()
  await expect(page.getByRole("cell", { name: "Open" })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^View Document ID/ })
  ).not.toHaveCount(0)
  await page.getByLabel("Serial / Build Number").fill("IMHO-27-001")
  await pickDate(page, "Date of Release", new Date().toISOString().slice(0, 10))
  await choose(
    page,
    "Were any Non-Conformance Reports (D9.5) raised during testing?",
    "Yes"
  )
  await choose(
    page,
    "If Yes, have all NCRs been successfully reworked (D9.6) and re-tested?",
    "Yes"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await sign(page, "Lead QA Officer Signature")
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("NCRs still open: IMHO-NCR-26-001")).toBeVisible({
    timeout: 30_000,
  })

  // The LE waives the NCR, which closes it.
  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.5?cycle=1`, {
    waitUntil: "networkidle",
  })
  await page
    .getByLabel("Why did this failure occur?")
    .fill("Spatter on a seam out of sight, away from the meat")
  await choose(
    page,
    "Decision by Lead Engineer",
    "USE AS-IS (Requires Client Waiver)"
  )
  await choose(
    page,
    "Has this been routed to the Shop Floor via a D9.6 Rework Order?",
    "No"
  )
  await expect(page.getByText("✓ Saved")).toBeVisible()
  await sign(page, "Lead Engineer Signature", "Non-Conformance Report")

  await page.context().clearCookies()
  await signIn(page, qa.email)
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  await page.getByRole("button", { name: /^Submit/ }).click()
  await expect(page.getByText("Submitted").first()).toBeVisible({
    timeout: 30_000,
  })

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  await expect(
    page.getByRole("button", { name: "Sign Head of Engineering Signature" })
  ).toHaveCount(0)

  await page.context().clearCookies()
  await signIn(page, le.email)
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  await sign(page, "Lead Engineer Signature")

  await page.context().clearCookies()
  await signIn(page, he.email)
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  await sign(
    page,
    "Head of Engineering Signature",
    "Final QA Release Certificate"
  )

  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto(`/projects/${project.id}/tools/D9.7`, {
    waitUntil: "networkidle",
  })
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
})
