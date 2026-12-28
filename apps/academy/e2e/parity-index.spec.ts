import { eq } from "drizzle-orm"

import { personProjectRoles, projects } from "@/db/schema"
import { PARITY_INDEX } from "@/lib/tool-id"
import { handInPhases } from "@/scripts/db/hand-in-phases"
import {
  completeProductPhases,
  sampleParityValues,
} from "@/scripts/db/peeler-answers"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  makeReadyProject,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 180_000 })

const DELIVERABLES = "Deliverables index"

const SPECS = "Specifications and how each is shown to be met"

const AUDITS = "Cross-phase audit"

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, PARITY_INDEX))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")

  if (text !== "") {
    await page.keyboard.type(text)
  }
}

async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

// Builds a fresh product design project with P1 to P6 approved through the app's own
// steps and P7.1 filled like Cassava Peeler Ready to Close (22/23 specs, 4/5 audits).
async function makeClosingProject() {
  const made = await makeReadyProject()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database
      .insert(personProjectRoles)
      .values(
        (["DE", "AN", "CA", "TE"] as const).map((role) => ({
          projectId,
          personId: leader.id,
          role,
        }))
      )
      .onConflictDoNothing()

    const now: readonly [number, number] = [0, 0]

    const [stored] = await database
      .select({ requestId: projects.requestId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))

    const reached = await handInPhases(
      database,
      (email) =>
        Promise.resolve(email === leader.email ? leader.id : supervisor.id),
      {
        ...stored!,
        serviceTrack: "AC-PD",
        leader,
        supervisor,
        phases: completeProductPhases(leader, {
          "02A": now,
          "02B": now,
          "02C": now,
          "02D": now,
          "02E": now,
          "02F": now,
        }),
      }
    )

    expect(reached?.projectId).toBe(projectId)

    await saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId,
        toolId: PARITY_INDEX,
        values: sampleParityValues({ all: false }),
      },
    })
  })

  return made
}

test("student verifies P7.1 with keyboard alone, supervisor reads and comments on an audit row, staff gets 404, and mobile has no sideways scroll", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor, staff } = await makeClosingProject()
  const parityUrl = `${project.path}/tools/${PARITY_INDEX}`
  const phaseUrl = `${project.path}/phases/02G`

  await signIn(page, leader.email)
  await page.goto(parityUrl)

  await expect(
    page.getByRole("heading", { name: "P7.1 Parity & TDP Index" })
  ).toBeVisible({ timeout: 30_000 })

  // Deliverables index: 6 Verified.
  await expect(table(page, DELIVERABLES)).toContainText(
    "P1 Brief and specifications"
  )
  await expect(table(page, DELIVERABLES)).toContainText(
    "P6 Prototype and tests"
  )
  await expect(total(page, "Phases verified")).toHaveText("6 of 6")

  // Specifications: 23 rows, DS-001 shows TST-02 Pass, DS-021 says To explain, 22 of 23 settled.
  await expect(total(page, "Settled")).toHaveText("22 of 23")
  await expect(total(page, "Not met")).toHaveText("0")

  const ds001Row = table(page, SPECS)
    .getByRole("row")
    .filter({ hasText: "DS-001" })

  await expect(ds001Row).toContainText("TST-02 Pass")
  await expect(ds001Row).toContainText("Shown")

  const ds021Row = table(page, SPECS)
    .getByRole("row")
    .filter({ hasText: "DS-021" })

  await expect(ds021Row).toContainText("To explain")

  // Audits: 4 of 5 passed, 0 broken links, Parity "Not verified yet".
  await expect(total(page, "Audits passed")).toHaveText("4 of 5")
  await expect(total(page, "Broken links")).toHaveText("0")
  await expect(total(page, "Parity")).toHaveText("Not verified yet")

  // Typing a text on DS-021 turns it to Explained at once and G-7.2 passes after save.
  await type(
    page,
    cell(page, SPECS, "How it is shown otherwise", 21),
    "Confirmed 230 V on motor nameplate."
  )
  await expect(ds021Row).toContainText("Explained")
  await expect(total(page, "Settled")).toHaveText("23 of 23")
  await keeps(project.id, /Confirmed 230 V on motor nameplate/)

  // Removing MM-4 from QA-02 turns QA-02 to Pending and shows the message with MM-4.
  const qa02Row = table(page, AUDITS)
    .getByRole("row")
    .filter({ hasText: "QA-02" })

  await type(
    page,
    cell(page, AUDITS, "Explanation or corrective action", 2),
    "ORG-08: bought ready-made and fixed to CG-07."
  )
  await expect(qa02Row).toContainText("Pending")
  await expect(qa02Row).toContainText(
    "Say something about each open point by its ID: MM-4."
  )
  await expect(total(page, "Audits passed")).toHaveText("3 of 5")

  // Restoring MM-4 clears the error and turns QA-02 back to Pass.
  await type(
    page,
    cell(page, AUDITS, "Explanation or corrective action", 2),
    "ORG-08: bought ready-made. MM-4: hopper volume informs CG-01."
  )
  await expect(qa02Row).not.toContainText(
    "Say something about each open point by its ID: MM-4."
  )
  await expect(qa02Row).toContainText("Pass")
  await expect(total(page, "Audits passed")).toHaveText("4 of 5")

  // Setting QA-05 to Fail with empty text says "Say what must be done."
  const qa05Row = table(page, AUDITS)
    .getByRole("row")
    .filter({ hasText: "QA-05" })

  await type(
    page,
    cell(page, AUDITS, "Explanation or corrective action", 5),
    ""
  )
  await pick(page, cell(page, AUDITS, "Team's check", 5), "Fail")
  await expect(qa05Row).toContainText("Say what must be done.")

  // Setting QA-05 to Pass clears the error and makes Parity say "100% parity verified".
  await pick(page, cell(page, AUDITS, "Team's check", 5), "Pass")
  await expect(qa05Row).not.toContainText("Say what must be done.")
  await expect(total(page, "Audits passed")).toHaveText("5 of 5")
  await expect(total(page, "Parity")).toHaveText("100% parity verified")
  await keeps(project.id, /"id":"QA-05","check":"Pass"/)

  // On /phases/02G, G-7.1, G-7.2 and G-7.3 all pass!
  await page.goto(phaseUrl)
  await expect(check(page, "G-7.1")).toContainText("6 of 6")
  await expect(check(page, "G-7.1")).toContainText("Passed")
  await expect(check(page, "G-7.2")).toContainText("23 of 23")
  await expect(check(page, "G-7.2")).toContainText("Passed")
  await expect(check(page, "G-7.3")).toContainText("5 of 5")
  await expect(check(page, "G-7.3")).toContainText("Passed")

  // Light, dark and 375px phone layout: each row is a card, zero sideways scroll.
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const url of [parityUrl, phaseUrl]) {
      await page.goto(url)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  // Supervisor reads (nothing to type in) and comments on QA-02.
  const supContext = await browser.newContext()
  const supPage = await supContext.newPage()

  await signIn(supPage, supervisor.email)
  await supPage.goto(parityUrl)
  await expect(
    supPage.getByRole("heading", { name: "P7.1 Parity & TDP Index" })
  ).toBeVisible()
  await expect(
    cell(supPage, AUDITS, "Explanation or corrective action", 2)
  ).not.toBeEditable()
  await expect(cell(supPage, AUDITS, "Team's check", 2)).toBeDisabled()

  await supPage.getByRole("button", { name: /Comments on QA-02/i }).click()
  await supPage
    .getByRole("textbox", { name: /Comment/i })
    .fill("Verified ORG-08 and MM-4 rationale.")
  await supPage.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    supPage.getByText("Verified ORG-08 and MM-4 rationale.")
  ).toBeVisible()
  await supContext.close()

  // IMHOGEN staff sees Page not found.
  const staffContext = await browser.newContext()
  const staffPage = await staffContext.newPage()

  await signIn(staffPage, staff.email, "Supervisors to confirm or replace")
  await staffPage.goto(parityUrl)
  await expect(staffPage.getByText("Page not found")).toBeVisible()
  await staffContext.close()
})
