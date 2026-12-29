import { eq } from "drizzle-orm"

import { projects, type JsonObject, type ServiceTrack } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { PASS, PENDING } from "@/lib/phase-audit"
import { TAG_PARITY } from "@/lib/tool-id"
import { handInPhases } from "@/scripts/db/hand-in-phases"
import {
  improvedLinePhases,
  newLinePhases,
  sampleTagParity,
} from "@/scripts/db/samples/rdp-452"
import type { SeedPerson } from "@/scripts/db/seed-data"
import { changeRoles } from "@/server/projects/change-people"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  makeApprovedLine,
  makePerson,
  makeStaff,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeProcessProject } from "./support/process"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 180_000 })

const INDEX = "Phase index"

const AUDITS = "Tag parity audit"

const EXPLANATION = "Explanation or corrective action"

const ALL_SIX =
  "HAZ-06, P-101, V-101, V-302 and PSV-301 are right. CAL-01 is of the old line."

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const audit = (page: Page, id: string) =>
  table(page, AUDITS)
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const cell = (page: Page, name: string, row: number) =>
  table(page, AUDITS).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

const keeps = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, TAG_PARITY))?.payload),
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

type Person = { id: string; name: string; email: string }

// Hands in what is left of the earlier phases, through the app's own steps, so P8 opens.
async function reachClosing(
  {
    project,
    leader,
    supervisor,
  }: { project: { id: string }; leader: Person; supervisor: Person },
  serviceTrack: ServiceTrack,
  answers?: JsonObject
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)
    const projectId = project.id

    await changeRoles({
      ctx,
      input: {
        projectId,
        personId: leader.id,
        roles: ["DE", "AN", "CA", "TE"],
      },
    })

    const [stored] = await database
      .select({ requestId: projects.requestId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))

    const asSeeded = ({ name, email }: Person): SeedPerson => ({ name, email })
    const by = asSeeded(leader)

    const reached = await handInPhases(
      database,
      async (email) => (email === leader.email ? leader.id : supervisor.id),
      {
        ...stored!,
        serviceTrack,
        leader: by,
        supervisor: asSeeded(supervisor),
        phases:
          serviceTrack === "AC-PR-A"
            ? improvedLinePhases(by, [0, 0])
            : // P3 and P4 are approved already.
              newLinePhases(by, [0, 0]).slice(2),
      }
    )

    expect(reached?.projectId).toBe(projectId)

    if (answers) {
      await saveScreen({
        ctx,
        input: { projectId, toolId: TAG_PARITY, values: answers },
      })
    }
  })
}

const pathsOf = ({ path }: { path: string }) => ({
  screen: `${path}/tools/${TAG_PARITY}`,
  phase: `${path}/phases/03H`,
})

async function fitsAPhone(page: Page, paths: string[]) {
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of paths) {
      await page.goto(path)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
}

test("a new line explains its last open points with the keyboard alone, and both checks pass", async ({
  page,
  browser,
}) => {
  const made = await makeApprovedLine()
  const { project, leader, supervisor } = made
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const { screen, phase } = pathsOf(project)

  await makeStaff(staff.email)
  await reachClosing(made, "AC-PR-B", sampleTagParity)
  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(
    page.getByRole("heading", { name: "P8.1 Tag Parity & Index" })
  ).toBeVisible({ timeout: 30_000 })

  // Before the chapters in the menu.
  const folder = page.getByRole("region", { name: "Thesis and closing" })

  await expect(folder).toContainText(/Tag Parity & Index[\s\S]*Chapters/)

  const phases = table(page, INDEX).getByRole("row")

  await expect(phases.filter({ hasText: "P1 Map" })).toContainText("Not needed")
  await expect(phases.filter({ hasText: "P5 Controls" })).toContainText(
    "Verified"
  )
  await expect(total(page, "Phases verified")).toHaveText("5 of 5")
  await expect(total(page, "Phases not needed")).toHaveText("2")
  await expect(total(page, "Audits passed")).toHaveText("4 of 5")
  await expect(total(page, "Parity")).toHaveText("Not verified yet")

  const row = audit(page, "QA-05")

  await expect(row).toContainText("No safety check for: HAZ-06.")

  // Pass with a text that names five of the six says which one is missing, until it is
  // there.
  await type(
    page,
    cell(page, EXPLANATION, 5),
    "HAZ-06, P-101, V-101, V-302, PSV-301"
  )
  await pick(page, cell(page, "Team's check", 5), PASS)

  const missing = "Say something about each open point by its ID: CAL-01."

  await expect(row).toContainText(missing)
  await type(page, cell(page, EXPLANATION, 5), ALL_SIX)
  await expect(row).not.toContainText(missing)
  await expect(total(page, "Parity")).toHaveText("100% tag parity")

  // Fail asks what must be done, and Pass takes the message away again.
  await type(page, cell(page, EXPLANATION, 1), "")
  await pick(page, cell(page, "Team's check", 1), "Fail")
  await expect(audit(page, "QA-01")).toContainText("Say what must be done.")
  await pick(page, cell(page, "Team's check", 1), PASS)
  await expect(audit(page, "QA-01")).not.toContainText("Say what must be done.")
  await expect
    .poll(
      async () => {
        const audits = tableOf(
          (await recordOf(project.id, TAG_PARITY))?.payload,
          "audits"
        )

        return {
          qa01Check: audits.find((entry) => entry.id === "QA-01")?.check,
          qa05Explanation: audits.find((entry) => entry.id === "QA-05")
            ?.explanation,
        }
      },
      { timeout: 15_000 }
    )
    .toEqual({ qa01Check: PASS, qa05Explanation: ALL_SIX })

  await page.goto(phase)

  for (const id of ["G-8.1", "G-8.2"]) {
    await expect(check(page, id)).toContainText("5 of 5")
    await expect(check(page, id)).toContainText("Passed")
  }

  await fitsAPhone(page, [screen, phase])

  // The supervisor reads, and comments on an audit.
  const supContext = await browser.newContext()
  const supPage = await supContext.newPage()

  await signIn(supPage, supervisor.email)
  await supPage.goto(screen)
  await expect(cell(supPage, EXPLANATION, 3)).not.toBeEditable()
  await expect(cell(supPage, "Team's check", 3)).toBeDisabled()
  await supPage.getByRole("button", { name: /Comments on QA-03/i }).click()
  await supPage
    .getByRole("textbox", { name: /Comment/i })
    .fill("Is EQ-08 really never measured?")
  await supPage.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    supPage.getByText("Is EQ-08 really never measured?")
  ).toBeVisible()
  await supContext.close()

  const staffContext = await browser.newContext()
  const staffPage = await staffContext.newPage()

  await signIn(staffPage, staff.email, "Supervisors to confirm or replace")
  await staffPage.goto(screen)
  await expect(staffPage.getByText("Page not found")).toBeVisible()
  await staffContext.close()
})

test("an existing line has one audit to answer, and nothing to type in the others", async ({
  page,
}) => {
  const made = await makeProcessProject()
  const { project, leader } = made
  const { screen, phase } = pathsOf(project)

  await reachClosing(made, "AC-PR-A")
  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(
    page.getByRole("heading", { name: "P8.1 Tag Parity & Index" })
  ).toBeVisible({ timeout: 30_000 })

  for (const name of ["P3 Flow", "P4 Equipment", "P5 Controls"]) {
    await expect(
      table(page, INDEX).getByRole("row").filter({ hasText: name })
    ).toContainText("Not needed")
  }

  for (const row of [1, 2, 3, 4]) {
    await expect(audit(page, `QA-0${row}`)).toContainText("Not needed")
    await expect(cell(page, EXPLANATION, row)).toHaveCount(0)
    await expect(cell(page, "Team's check", row)).toHaveCount(0)
  }

  await expect(table(page, AUDITS).getByRole("textbox")).toHaveCount(1)
  await expect(table(page, AUDITS).getByRole("combobox")).toHaveCount(1)
  await expect(cell(page, "Team's check", 5)).toContainText(PENDING)

  await type(page, cell(page, EXPLANATION, 5), "CAL-01 is of the new layout.")
  await pick(page, cell(page, "Team's check", 5), PASS)
  await expect(total(page, "Audits passed")).toHaveText("1 of 1")
  await expect(total(page, "Parity")).toHaveText("100% tag parity")
  await keeps(project.id, /CAL-01 is of the new layout/)

  await page.reload()
  await expect(cell(page, EXPLANATION, 5)).toHaveValue(
    "CAL-01 is of the new layout."
  )
  await page.goto(phase)
  await expect(check(page, "G-8.1")).toContainText("4 of 4")
  await expect(check(page, "G-8.2")).toContainText("1 of 1")
  await fitsAPhone(page, [screen])
})
