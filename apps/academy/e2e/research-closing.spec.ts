import { eq } from "drizzle-orm"

import { people, projects } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { RESEARCH_PARITY, RESEARCH_VAULT, toolIdOf } from "@/lib/tool-id"
import { closedResearch } from "@/scripts/db/closed-research"
import { sampleResearchParity } from "@/scripts/db/samples/rdp-457"
import { handInPhases } from "@/scripts/db/hand-in-phases"
import {
  mensahBonsu,
  type SeedPerson,
  type SeedScreens,
} from "@/scripts/db/seed-data"
import { seedResearchClosing } from "@/scripts/db/seed-research-closing"
import { fillScreens } from "@/scripts/db/seed-screens"
import { CHAPTER_IDS } from "@/scripts/db/short-chapters"
import { saveScreen } from "@/server/phases/save-screen"
import { changeRoles } from "@/server/projects/change-people"

import {
  asPerson,
  makePerson,
  makeReadyProject,
  makeStaff,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { practise } from "./support/practice"
import { expect, test, type Locator, type Page } from "./support/test"

test.describe.configure({ timeout: 240_000 })

// A step that cannot be done fails soon, and not at the end of the time.
test.use({ actionTimeout: 15_000 })

const HEADING = "P8.3 Vault, Hours & Handoff"

const LIMITS = "Limits of this research"

const HOURS = "Hours and lessons learned"

const CHECKLIST = "Closing checklist"

const HANDOFFS = "What should follow"

const TARGETS = "Targets for a product design"

const BASIS = "Design basis for a new line"

const FEEDBACK = "Defence feedback"

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const rowOf = (page: Page, name: string, text: string) =>
  table(page, name).getByRole("row").filter({ hasText: text })

const cell = (page: Page, of: string, name: string, row: number) =>
  table(page, of).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")

  if (text !== "") {
    await page.keyboard.type(text)
  }
}

// The options a list offers, by the keyboard. It is closed again.
async function offeredIn(page: Page, at: Locator) {
  await at.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("option").first()).toBeVisible()

  const names = await page.getByRole("option").allTextContents()

  await page.keyboard.press("Escape")
  await expect(page.getByRole("listbox")).toHaveCount(0)

  return names
}

async function pick(page: Page, at: Locator, option: string | RegExp) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

// What is saved in one cell, by the place of its row.
const keeps = (
  projectId: string,
  toolId: string,
  [of, row, column]: [table: string, row: number, column: string],
  value: string | number | undefined
) =>
  expect
    .poll(
      async () =>
        tableOf((await recordOf(projectId, toolId))?.payload, of)[row - 1]?.[
          column
        ] ?? undefined,
      { timeout: 15_000 }
    )
    .toBe(value)

const rowsSaved = (projectId: string, of: string) =>
  expect.poll(
    async () =>
      tableOf((await recordOf(projectId, RESEARCH_VAULT))?.payload, of).length,
    { timeout: 15_000 }
  )

// Filled like Flash Dryer Research Ready to Close, or like Flash Dryer Research with a
// Disproved Idea, through the app's own steps.
async function makeClosing({ isDisproved = false } = {}) {
  const made = await makeReadyProject({ output: "research" })
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await changeRoles({
      ctx: asPerson(database, leader),
      input: { projectId, personId: leader.id, roles: ["DE", "AN", "TE"] },
    })

    const [stored] = await database
      .select({ requestId: projects.requestId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))

    const { requestId, name } = stored!
    const by: SeedPerson = { name: leader.name, email: leader.email }

    // The lecturer of the samples is the one of this project here.
    const idOf = async (email: string) =>
      email === leader.email ? leader.id : supervisor.id

    const closed = closedResearch({
      requestId,
      name,
      by,
      ...(isDisproved && { disproved: { reason: "It is the core idea." } }),
    })

    const recordsOf = (teams: readonly SeedScreens[] = []) =>
      teams.flatMap(({ records }) => records)

    await handInPhases(database, idOf, {
      requestId,
      name,
      serviceTrack: "AC-RD",
      leader: by,
      supervisor: mensahBonsu,
      phases: [
        {
          workbook: "04A",
          roles: ["PL", "DE", "AN"],
          records: recordsOf(closed.screens),
          limits: [
            {
              limit: "capex_ceiling",
              value: "265000",
              reason: "The most the cooperative can finance.",
            },
          ],
          submitted: 0,
          approved: 0,
        },
      ],
    })
    await fillScreens(
      database,
      { projectId, requestId, records: recordsOf(closed.nextScreens) },
      idOf
    )
    expect(await closed.reach(database, idOf)).toBe(projectId)

    if (!isDisproved) {
      await saveScreen({
        ctx: asPerson(database, leader),
        input: {
          projectId,
          toolId: RESEARCH_PARITY,
          values: sampleResearchParity,
        },
      })
      await seedResearchClosing(database, idOf, {
        projectId,
        requestId,
        leader: by,
        supervisor: { name: supervisor.name, email: supervisor.email },
      })
    }
  })

  return {
    ...made,
    vault: `${project.path}/tools/${RESEARCH_VAULT}`,
    phase: `${project.path}/phases/04H`,
  }
}

const open = async (page: Page, path: string, name = HEADING) => {
  await page.goto(path)
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible({
    timeout: 30_000,
  })
}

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

test("research goes from its last open points to a shared portfolio", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor, vault, phase } = await makeClosing()
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)
  await signIn(page, leader.email)
  await open(page, vault)

  // The hours of the sheet.
  await expect(cell(page, HOURS, "Variance (Hrs)", 2)).toHaveValue("+1.5")
  await expect(cell(page, HOURS, "Variance (%)", 3)).toHaveValue("-6.3%")
  await expect(total(page, "Estimated hours")).toHaveText("125")
  await expect(total(page, "Actual hours")).toHaveText("128.5")
  await expect(total(page, "Variance")).toHaveText("+3.5 h")
  await expect(total(page, "Variance (%)")).toHaveText("+2.8%")
  await expect(rowOf(page, LIMITS, "ACK-03")).toContainText(
    "SOL-01: GHS 245,000"
  )

  // The one cell to fill in is in view on a laptop.
  await page.setViewportSize({ width: 1280, height: 800 })
  await rowOf(page, LIMITS, "ACK-03")
    .getByText("AN")
    .evaluate((name) =>
      name.scrollIntoView({ block: "center", inline: "nearest" })
    )
  await expect(cell(page, LIMITS, "Confirmed?", 3)).toBeInViewport({
    ratio: 0.9,
  })

  // Without the hours of P6 the checklist and the check say so.
  const sixth = cell(page, HOURS, "Actual Hrs", 6)
  const wrong = page.getByText("Enter a number above 0.")

  await expect(rowOf(page, CHECKLIST, "ARC-05")).toContainText("Done")
  await expect(
    rowOf(page, CHECKLIST, "ARC-05").locator('[data-tone="done"]')
  ).toHaveText("Done")
  await expect(rowOf(page, HANDOFFS, "HND-01")).toContainText(
    "After final approval"
  )
  await type(page, sixth, "0")
  await expect(wrong).toBeVisible()
  await type(page, sixth, "")
  await expect(wrong).toHaveCount(0)
  await expect(rowOf(page, CHECKLIST, "ARC-05")).toContainText("Open")
  await keeps(project.id, RESEARCH_VAULT, ["hours", 6, "actual"], undefined)
  await page.goto(phase)
  await expect(rowOf(page, "Checks", "G-8.4")).toContainText(
    "Not complete: P6."
  )
  await expect(rowOf(page, "Checks", "G-8.3")).toContainText(
    "Not confirmed: ACK-03."
  )
  await expect(button(page, "Submit for review")).toBeDisabled()

  // The last limit, with the keyboard.
  await open(page, vault)
  await type(page, sixth, "26.5")
  await pick(page, cell(page, LIMITS, "Confirmed?", 3), "Yes")
  await keeps(project.id, RESEARCH_VAULT, ["hours", 6, "actual"], 26.5)
  await keeps(project.id, RESEARCH_VAULT, ["limits", 3, "confirmed"], "Yes")

  // QA-05 of P8.1.
  await open(
    page,
    `${project.path}/tools/${RESEARCH_PARITY}`,
    "P8.1 Parity & R&D Index"
  )
  await pick(page, page.getByLabel("Team's check, row 5"), "Pass")
  await expect(total(page, "Parity")).toHaveText("100% parity verified")
  await keeps(project.id, RESEARCH_PARITY, ["audits", 5, "check"], "Pass")

  // The supervisor reads P8.3, closes the feedback and approves the last chapters.
  const theirs = await browser.newContext()
  const lecturer = await theirs.newPage()

  await signIn(lecturer, supervisor.email)
  await open(lecturer, vault)

  for (const name of [LIMITS, HOURS, HANDOFFS, TARGETS, BASIS]) {
    for (const role of ["textbox", "combobox", "spinbutton"] as const) {
      await expect(
        table(lecturer, name).getByRole(role, { disabled: false })
      ).toHaveCount(0)
    }
  }

  await expect(button(lecturer, "Add row")).toHaveCount(0)
  await lecturer.goto(`${project.path}/thesis`)
  await rowOf(lecturer, FEEDBACK, "FB-03")
    .getByRole("button", { name: "Close", exact: true })
    .click()
  await dialog(lecturer).getByRole("button", { name: "Close FB-03" }).click()
  await expect(dialog(lecturer)).toHaveCount(0)
  await expect(rowOf(lecturer, FEEDBACK, "FB-03")).toContainText("Closed")

  for (const id of CHAPTER_IDS.slice(6)) {
    await lecturer.goto(`${project.path}/tools/${toolIdOf("04H", id)}`)
    await button(lecturer, "Approve").click()
    await dialog(lecturer).getByRole("button", { name: "Approve" }).click()
    await expect(dialog(lecturer)).toHaveCount(0)
    await expect(button(lecturer, "Approve")).toHaveCount(0)
  }

  // Nobody else finds it, IMHOGEN's staff included.
  const others = await browser.newContext()
  const stranger = await others.newPage()

  await signIn(stranger, staff.email, "Supervisors to confirm or replace")
  await stranger.goto(vault)
  await expect(
    stranger.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
  await others.close()

  // The release list, the signatures and the submission.
  await page.goto(phase)

  for (const id of ["G-8.1", "G-8.2", "G-8.3", "G-8.4", "T-1", "T-2"]) {
    await expect(rowOf(page, "Checks", id)).toContainText("Passed")
  }

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    const release = rowOf(page, "Release list", id)

    await release.getByRole("radio", { name: "Checked", exact: true }).click()
    await expect(
      release.getByRole("radio", {
        name: "Checked",
        exact: true,
        checked: true,
      })
    ).toBeVisible()
  }

  const signOff = table(page, "Sign-off")

  for (const says of [
    "Index, thesis and limits",
    "Research questions, literature, proof of concept and handoffs",
    "Calibration, comparison, feasibility and experiments",
  ]) {
    await expect(signOff).toContainText(says)
  }

  for (let left = 3; left > 0; left -= 1) {
    const signs = signOff.getByRole("button", { name: /^Sign/ })

    await expect(signs).toHaveCount(left)
    await expect(signs.first()).toBeEnabled()
    await signs.first().click()
    await dialog(page).getByRole("button", { name: "Sign" }).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  await button(page, "Submit for review").click()
  await expect(page.getByRole("main").locator("#phase-state")).toContainText(
    "In review"
  )

  // The closing fee, on the practice page.
  await page.goto(`${project.path}/closing-fee`)
  await button(page, "Start payment").click()
  await dialog(page)
    .getByRole("radio", { name: "This project GHS 200", exact: true })
    .click()
  await dialog(page).getByRole("button", { name: "Continue" }).click()
  await button(page, "Pay all that is left, GHS 200").click()
  await expect(
    page.getByRole("heading", { name: "Practice payment" })
  ).toBeVisible()
  await practise(page, "Pay")
  await expect(page.locator("main .look-state").first()).toHaveText("Paid")

  // The final approval.
  await lecturer.goto(phase)
  await button(lecturer, "Give final approval").click()
  await dialog(lecturer)
    .getByRole("button", { name: "Give final approval" })
    .click()
  await expect(lecturer.getByRole("heading", { level: 1 })).toHaveText(
    "Phases to review"
  )
  await theirs.close()

  await page.goto(project.path)
  await expect(
    page.locator("main").getByText("Finished", { exact: true }).first()
  ).toBeVisible()
  await open(page, vault)

  for (const id of ["ARC-01", "ARC-02", "ARC-03", "ARC-05", "ARC-06"]) {
    await expect(rowOf(page, CHECKLIST, id)).toContainText("Done")
  }

  await expect(rowOf(page, CHECKLIST, "ARC-04")).toContainText("Optional")
  await fitsAPhone(page, [vault, phase])

  // The leader shares the page, and a visitor who is not signed in opens it.
  await page.goto(`${project.path}/portfolio`)
  await button(page, "Share").click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Share" })
    .click()
  await expect(page.getByText("Shared", { exact: true })).toBeVisible()

  const address = await page
    .getByRole("link", { name: "View page" })
    .getAttribute("href")

  const outside = await browser.newContext()
  const visitor = await outside.newPage()

  await visitor.goto(address!)
  await expect(visitor.getByText("Approved project")).toBeVisible()

  const [named] = await withDatabase((database) =>
    database
      .select({ name: people.name, email: people.email })
      .from(people)
      .where(eq(people.id, leader.id))
  )

  const html = await visitor.content()

  // Nobody agreed to be named.
  expect(html).not.toContain(named!.name)
  expect(html).not.toContain(named!.email)
  await outside.close()
})

test("handoffs, their targets and their design basis follow each other with the keyboard alone", async ({
  page,
}) => {
  const { project, leader, vault } = await makeClosing()

  await signIn(page, leader.email)
  await open(page, vault)

  // Each list offers only what becomes such a project.
  const targetFor = cell(page, TARGETS, "For", 1)
  const names = await offeredIn(page, targetFor)

  expect(names).toHaveLength(1)
  expect(names[0]).toContain("HND-01")

  const lines = await offeredIn(page, cell(page, BASIS, "For", 1))

  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain("HND-02")

  // Without its two targets the design asks for one, at its row.
  const asks = rowOf(page, HANDOFFS, "HND-01").getByText(
    "Add a target for this design below."
  )

  for (const id of ["HTG-01", "HTG-02"]) {
    await expect(asks).toHaveCount(0)
    await page
      .getByRole("button", { name: `Remove ${id}`, exact: true })
      .press("Enter")
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove" })
      .press("Enter")
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
  }

  await expect(asks).toBeVisible()
  await rowsSaved(project.id, "designTargets").toBe(0)

  // The keyboard goes on at Add row. The message goes with the first target.
  const add = page
    .getByRole("region", { name: TARGETS })
    .getByRole("button", { name: "Add row" })

  await expect(add).toBeFocused()
  await page.keyboard.press("Enter")
  await pick(page, cell(page, TARGETS, "For", 1), /HND-01/)
  await expect(asks).toHaveCount(0)

  // A second Raw Feed Rate for the same line, and one out of its range.
  await page
    .getByRole("region", { name: BASIS })
    .getByRole("button", { name: "Add row" })
    .press("Enter")
  await pick(page, cell(page, BASIS, "For", 6), /HND-02/)
  await pick(page, cell(page, BASIS, "Design parameter", 6), "Raw Feed Rate")
  await expect(page.getByText("This parameter is there already.")).toBeVisible()
  await expect(cell(page, BASIS, "Unit", 6)).toHaveText("kg/hr")
  await pick(
    page,
    cell(page, BASIS, "Design parameter", 6),
    "Raw Feed Moisture Content"
  )
  await type(page, cell(page, BASIS, "Value", 6), "100")
  await expect(
    page.getByText("Enter 0 or more, and less than 100.")
  ).toBeVisible()
  await pick(page, cell(page, BASIS, "Design parameter", 6), "Other")
  await expect(
    page.getByText("Enter 0 or more, and less than 100.")
  ).toHaveCount(0)
  await expect(page.getByText("This parameter is there already.")).toHaveCount(
    0
  )
  await type(page, cell(page, BASIS, "Name", 6), "Air speed")
  await type(page, cell(page, BASIS, "Unit", 6), "m/s")
  await keeps(project.id, RESEARCH_VAULT, ["lineBasis", 6, "unit"], "m/s")

  // One that becomes something else leaves its target without a pick.
  await pick(page, cell(page, HANDOFFS, "Becomes", 1), "Later work")
  await expect(page.getByText("HND-01 is not one of the options")).toBeVisible()
  await keeps(
    project.id,
    RESEARCH_VAULT,
    ["handoffs", 1, "becomes"],
    "Later work"
  )
  await fitsAPhone(page, [vault])
})

test("a team whose idea was disproved has nothing to type for the hours of P7", async ({
  page,
}) => {
  const { leader, vault } = await makeClosing({ isDisproved: true })

  await signIn(page, leader.email)
  await open(page, vault)
  await expect(rowOf(page, HOURS, "P7 ")).toContainText("Not needed")

  for (const name of [
    "Key lesson learned",
    "Recommended improvement",
    "Est. Hrs",
    "Actual Hrs",
  ]) {
    await expect(cell(page, HOURS, name, 7)).toHaveCount(0)
    await expect(cell(page, HOURS, name, 6)).toHaveCount(1)
  }

  await fitsAPhone(page, [vault])
})
