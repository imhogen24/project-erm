import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleInstruments } from "@/scripts/db/seed-instruments"
import { fillScreens } from "@/scripts/db/seed-screens"
import { changeRoles } from "@/server/projects/change-people"

import {
  makeApprovedLine,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const HAZOP_TABLE = "Node-by-node HAZOP deviation register"

const SIS_TABLE = "IEC 61511 SIS & P&ID redline feedback verification"

const SUMMARY_TABLE = "Phase summary"

// A line whose P4 is approved, with every screen of P5 filled.
async function makeHazopLine(withMissingTags = false) {
  const made = await makeApprovedLine()
  const { project, leader } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  const records = controlPhaseRecords(writer).map((entry) =>
    withMissingTags && entry.toolId === "03E-P5.2"
      ? { ...entry, values: sampleInstruments }
      : entry
  )

  await withDatabase(async (database) => {
    await changeRoles({
      ctx: { database, actor: leader.id },
      input: {
        projectId: project.id,
        personId: leader.id,
        roles: ["DE", "AN", "CA", "TE"],
      },
    })
    await fillScreens(
      database,
      { projectId: project.id, requestId: project.id, records },
      async () => leader.id
    )
  })

  return {
    ...made,
    p52: `${project.path}/tools/03E-P5.2`,
    p53: `${project.path}/tools/03E-P5.3`,
    p54: `${project.path}/tools/03E-P5.4`,
    phase: `${project.path}/phases/03E`,
    p6: `${project.path}/phases/03F`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const shown = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

const holds = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("P5.3 works out risks, tiers, red rows and messages live, and blocks submit", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, p53, phase } = await makeHazopLine()

  await signIn(page, leader.email)
  await page.goto(p53)

  // All four screens of Controls and hazards sit in order in the menu.
  const folder = page.getByRole("region", { name: "Controls and hazards" })

  await expect(folder.getByRole("link")).toHaveText([
    "Checks and sign-off",
    /Control & Limits/,
    /Instrument & P&ID/,
    /HAZOP Risk Matrix/,
    /Safety Closure & SIS/,
  ])

  // Reference table and sample totals.
  await expect(
    page.getByRole("table", { name: "Risk scoring reference" })
  ).toContainText("15–25")
  await expect(shown(page, "Hazards")).toHaveText("8")
  await expect(shown(page, "High or critical at first")).toHaveText("5")
  await expect(shown(page, "High or critical left")).toHaveText("0")
  await expect(shown(page, "Highest severity left")).toHaveText("5")
  await expect(shown(page, "Not closed")).toHaveText("0")

  // Setting Res L of HAZ-05 to 3 shows 12, High, red row, total 1, and status message.
  const haz05 = row(page, HAZOP_TABLE, "HAZ-05")

  await expect(haz05).not.toHaveClass(/warn-row/)
  await haz05.getByLabel("Res L").click()
  await page.getByRole("option", { name: /^3 / }).click()

  await expect(haz05.getByLabel("Residual Risk")).toHaveText("12")
  await expect(haz05.getByLabel("Residual Tier")).toHaveText("High")
  await expect(haz05).toHaveClass(/warn-row/)
  await expect(shown(page, "High or critical left")).toHaveText("1")
  await expect(haz05).toContainText(
    "This risk is still High or Critical. Reduce it to 9 or less before you close it."
  )
  await holds(project.id, "03E-P5.3", /"resL":"3"/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-07")).toContainText(
    "Still High or Critical: HAZ-05 (12)."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // Setting Res L of HAZ-05 to 4 says a safeguard cannot make it worse.
  await page.goto(p53)
  await haz05.getByLabel("Res L").click()
  await page.getByRole("option", { name: /^4 / }).click()
  await expect(haz05).toContainText(
    "A safeguard cannot make it worse. Pick at most the initial likelihood."
  )

  // Restoring Res L to 1 clears both messages; setting HAZ-06 to In Review fails CHK-07.
  await haz05.getByLabel("Res L").click()
  await page.getByRole("option", { name: /^1 / }).click()
  await expect(haz05).not.toContainText("cannot make it worse")
  await expect(haz05).not.toContainText("Reduce it to 9 or less")

  const haz06 = row(page, HAZOP_TABLE, "HAZ-06")

  await haz06.getByLabel("Status").click()
  await page.getByRole("option", { name: "In Review", exact: true }).click()
  await expect(shown(page, "Not closed")).toHaveText("1")
  await holds(project.id, "03E-P5.3", /"status":"In Review"/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-07")).toContainText(
    "Not closed: HAZ-06."
  )
})

test("P5.4 tracks uncovered hazards, P5.2 tag changes, and live summary", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, p52, p54, phase } = await makeHazopLine(true)

  await signIn(page, leader.email)

  // P5.2 lists IT-401 from both INT-03 and HAZ-03.
  await page.goto(p52)
  await expect(shown(page, "Named elsewhere, not in the index")).toHaveText(
    "IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)"
  )

  // P5.4 summary row 2 says Not yet with the sample counts.
  await page.goto(p54)
  await expect(shown(page, "On the P&ID")).toHaveText("6 of 6")
  await expect(shown(page, "Verified")).toHaveText("6 of 6")
  await expect(
    shown(page, "High or critical hazards with no verified layer")
  ).toHaveText("None")
  await expect(row(page, SUMMARY_TABLE, "ISA-5.1 & PLC I/O")).toContainText(
    "12 tags, 4 do not match, 333.3% spare channels"
  )
  await expect(row(page, SUMMARY_TABLE, "ISA-5.1 & PLC I/O")).toContainText(
    "Not yet"
  )

  // Setting SIS-06 to Pending lists HAZ-03 and HAZ-08 and fails CHK-08.
  const sis06 = row(page, SIS_TABLE, "SIS-06")

  await sis06.getByLabel("Status").click()
  await page.getByRole("option", { name: "Pending", exact: true }).click()
  await expect(
    shown(page, "High or critical hazards with no verified layer")
  ).toHaveText("HAZ-03, HAZ-08")
  await expect(row(page, SUMMARY_TABLE, "SIS & P&ID Feedback")).toContainText(
    "Not yet"
  )
  await holds(project.id, "03E-P5.4", /"status":"Pending"/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-08")).toContainText(
    "Not verified: SIS-06. No verified safety layer: HAZ-03, HAZ-08."
  )

  // Changing PT-501 on P5.2 makes PT-501 in SIS-05 a wrong answer on P5.4.
  await page.goto(p52)

  const pt501 = row(
    page,
    "ISA-5.1 master instrument & control index",
    "INS-06"
  )

  await pt501.getByLabel("ISA Tag").fill("PT-509")
  await holds(project.id, "03E-P5.2", /"tag":"PT-509"/)

  await page.goto(p54)
  await expect(row(page, SIS_TABLE, "SIS-05")).toContainText(
    "PT-501 is not one of the options"
  )
})

test("full P5 submission, supervisor review, comments, PDFs and opening P6", async ({
  page,
}) => {
  test.setTimeout(150_000)

  const { leader, supervisor, project, p53, p54, phase, p6 } =
    await makeHazopLine()

  await signIn(page, leader.email)
  await page.goto(phase)

  // Tick REL-01..REL-04 to Yes.
  const releases = page.getByRole("table", { name: "Release list" })

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await releases
      .getByRole("row")
      .filter({ has: page.getByText(id, { exact: true }) })
      .getByRole("radio", { name: "Yes" })
      .click()
  }

  // Sign PL, AN, CA and submit.
  const signOff = page.getByRole("table", { name: "Sign-off" })

  for (const role of [
    "Sign as Project Lead",
    "Sign as Analysis & Simulation Engineer",
    "Sign as CAD & Drafting Specialist",
  ]) {
    await signOff.getByRole("button", { name: role }).click()
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign", exact: true })
      .click()
    await expect(signOff.getByRole("button", { name: role })).toHaveCount(0)
  }

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(page.getByText("In review", { exact: true }).first()).toBeVisible()

  // Supervisor reads P5.3 and P5.4, comments on HAZ-05, downloads both PDFs, and approves.
  await signIn(page, supervisor.email)
  await page.goto(p53)
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("textbox").and(page.locator(":enabled"))
  ).toHaveCount(1)
  await expect(
    page.locator("main").getByRole("textbox").and(page.locator(":enabled"))
  ).toHaveAccessibleName("Add a comment")

  await page.getByRole("button", { name: "Comments on HAZ-05" }).click()

  const panel = page.getByRole("dialog")

  await panel.getByRole("textbox").fill("Verify valve closure time.")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByText("Verify valve closure time.")).toBeVisible()
  await page.keyboard.press("Escape")

  for (const toolId of ["03E-P5.3", "03E-P5.4"] as const) {
    const record = await recordOf(project.id, toolId)
    const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

    expect(pdf.ok()).toBe(true)
    expect(pdf.headers()["content-type"]).toContain("application/pdf")
  }

  await page.goto(p54)
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)

  await page.goto(phase)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews$/)

  // P5 is approved and P6 is open.
  await page.goto(phase)
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible()
  await page.goto(p6)
  await expect(page.getByText("Open", { exact: true }).first()).toBeVisible()
})

test("keyboard row management, light/dark themes and 375px mobile layout", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, p53, p54 } = await makeHazopLine()

  await signIn(page, leader.email)
  await page.goto(p53)

  await page.getByRole("button", { name: "Add row" }).press("Enter")
  await expect(row(page, HAZOP_TABLE, "HAZ-09")).toBeVisible()
  await page.getByRole("button", { name: /^Remove.*HAZ-09/ }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(row(page, HAZOP_TABLE, "HAZ-09")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^Remove.*HAZ-08/ })
  ).toBeFocused()

  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const [address, marker] of [
      [p53, "HAZ-05"],
      [p54, "SIS-02"],
    ] as const) {
      await page.goto(address)
      await expect(
        page.locator("main").getByText(marker, { exact: true }).first()
      ).toBeVisible()
      await expect(page.getByRole("columnheader").first()).toBeHidden()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
