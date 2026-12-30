import { eq } from "drizzle-orm"

import { people, projects } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { TAG_PARITY, toolIdOf, VAULT_LOCK } from "@/lib/tool-id"
import { handInPhases } from "@/scripts/db/hand-in-phases"
import {
  improvedLinePhases,
  newLinePhases,
  sampleTagParity,
} from "@/scripts/db/samples/rdp-452"
import type { SeedPerson } from "@/scripts/db/seed-data"
import { seedLineClosing } from "@/scripts/db/seed-line-closing"
import { CHAPTER_IDS } from "@/scripts/db/short-chapters"
import { saveScreen } from "@/server/phases/save-screen"
import { changeRoles } from "@/server/projects/change-people"

import { settleClosingFee } from "./support/closing-fee"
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

test.describe.configure({ timeout: 240_000 })

// A step that cannot be done fails soon, and not at the end of the time.
test.use({ actionTimeout: 15_000 })

const HOURS = "Hours and findings"

const CHECKLIST = "Closing checklist"

const MACHINES = "Custom machines"

const FEEDBACK = "Defence feedback"

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const rowOf = (page: Page, name: string, text: string) =>
  table(page, name).getByRole("row").filter({ hasText: text })

const cell = (page: Page, name: string, row: number) =>
  table(page, HOURS).getByLabel(`${name}, row ${row}`, { exact: true })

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

async function pick(page: Page, at: Locator, option: string) {
  await at.focus()
  await page.keyboard.press("Enter")

  const listed = page.getByRole("option", { name: option, exact: true })

  await expect(listed).toBeVisible()
  await listed.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toHaveCount(0)
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// What is saved in one cell of the hours, by the place of its row on the page.
const keepsHours = (
  projectId: string,
  row: number,
  column: string,
  value: string | number | undefined
) =>
  expect
    .poll(
      async () =>
        tableOf((await recordOf(projectId, VAULT_LOCK))?.payload, "hours")[
          row - 1
        ]?.[column] ?? undefined,
      { timeout: 15_000 }
    )
    .toBe(value)

type Person = { id: string; name: string; email: string }

type Made = {
  project: { id: string; path: string }
  leader: Person
  supervisor: Person
}

// Hands in what is left of the earlier phases, through the app's own steps, so P8 opens.
// A new line is then filled like Cassava Flour Line Ready to Close.
async function reachClosing(
  { project, leader, supervisor }: Made,
  serviceTrack: "AC-PR-A" | "AC-PR-B"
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
    const lecturer = asSeeded(supervisor)

    const idOf = async (email: string) =>
      email === leader.email ? leader.id : supervisor.id

    const reached = await handInPhases(database, idOf, {
      ...stored!,
      serviceTrack,
      leader: by,
      supervisor: lecturer,
      phases:
        serviceTrack === "AC-PR-A"
          ? improvedLinePhases(by, [0, 0])
          : // P3 and P4 are approved already.
            newLinePhases(by, [0, 0]).slice(2),
    })

    expect(reached?.projectId).toBe(projectId)

    if (serviceTrack === "AC-PR-B") {
      await saveScreen({
        ctx,
        input: { projectId, toolId: TAG_PARITY, values: sampleTagParity },
      })
      await seedLineClosing(database, idOf, {
        projectId,
        requestId: stored!.requestId,
        leader: by,
        supervisor: lecturer,
      })
    }
  })
}

const open = async (page: Page, path: string, name: string) => {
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

test("a new line goes from its last open points to a shared portfolio", async ({
  page,
  browser,
}) => {
  const made = await makeApprovedLine()
  const { project, leader, supervisor } = made
  const staff = await makePerson("Ama Owusu", { setUp: false })
  const lock = `${project.path}/tools/${VAULT_LOCK}`
  const phase = `${project.path}/phases/03H`

  await makeStaff(staff.email)
  await reachClosing(made, "AC-PR-B")
  await signIn(page, leader.email)
  await open(page, lock, "P8.3 Portfolio & Vault Lock")

  // The hours of the sheet, and nothing to type in for a phase the route leaves out.
  await expect(cell(page, "Variance (hrs)", 4)).toHaveValue("+1.5")
  await expect(cell(page, "Variance (%)", 4)).toHaveValue("+7.9%")
  await expect(total(page, "Estimated hours")).toHaveText("101")
  await expect(total(page, "Actual hours")).toHaveText("99.5")
  await expect(total(page, "Variance")).toHaveText("-1.5 h")
  await expect(total(page, "Variance (%)")).toHaveText("-1.5%")
  await expect(total(page, "Estimate")).toHaveText("Within 10%")

  for (const [row, name] of [
    [2, "P1 "],
    [3, "P2 "],
  ] as const) {
    await expect(rowOf(page, HOURS, name)).toContainText("Not needed")
    await expect(cell(page, "Est. Hrs", row)).toHaveCount(0)
    await expect(cell(page, "Cycle Rating", row)).toHaveCount(0)
  }

  await expect(rowOf(page, MACHINES, "EQ-02")).toContainText("Linked")
  await expect(rowOf(page, MACHINES, "EQ-05")).toContainText("Waiting list")
  await expect(rowOf(page, MACHINES, "EQ-07")).toContainText("Waiting list")
  await expect(rowOf(page, CHECKLIST, "ARC-03")).toContainText("Done")
  await expect(rowOf(page, CHECKLIST, "ARC-01")).toContainText(
    "At final approval"
  )

  // An effort that needs a look, then a wrong and a missing number.
  const sixth = cell(page, "Actual Hrs", 7)
  const wrong = page.getByText("Enter a number above 0.")

  await type(page, sixth, "40")
  await expect(total(page, "Estimate")).toHaveText(
    "Over 10%: review the effort"
  )
  await type(page, sixth, "0")
  await expect(wrong).toBeVisible()
  await type(page, sixth, "")
  await expect(wrong).toHaveCount(0)
  await expect(total(page, "Estimate")).toHaveText("-")
  await keepsHours(project.id, 7, "actual", undefined)

  await page.goto(phase)
  await expect(rowOf(page, "Checks", "G-8.3")).toContainText(
    "Not complete: P6."
  )
  await expect(button(page, "Submit for review")).toBeDisabled()

  await page.goto(lock)
  await type(page, sixth, "19.5")
  await expect(total(page, "Estimate")).toHaveText("Within 10%")
  await keepsHours(project.id, 7, "actual", 19.5)

  // QA-05 of P8.1.
  await page.goto(`${project.path}/tools/${TAG_PARITY}`)

  const inAudit = (name: string) =>
    page.getByLabel(`${name}, row 5`, { exact: true })

  await type(
    page,
    inAudit("Explanation or corrective action"),
    "HAZ-06, P-101, V-101, V-302 and PSV-301 are right. CAL-01 is of the old line."
  )
  await pick(page, inAudit("Team's check"), "Pass")
  await expect(total(page, "Parity")).toHaveText("100% tag parity")
  await keeps(project.id, TAG_PARITY, /"id":"QA-05","check":"Pass"/)

  // The supervisor reads P8.3, closes the feedback and approves the last chapters.
  const theirs = await browser.newContext()
  const lecturer = await theirs.newPage()

  await signIn(lecturer, supervisor.email)
  await open(lecturer, lock, "P8.3 Portfolio & Vault Lock")

  for (const role of ["textbox", "combobox", "spinbutton"] as const) {
    await expect(
      table(lecturer, HOURS).getByRole(role, { disabled: false })
    ).toHaveCount(0)
  }

  await lecturer.goto(`${project.path}/thesis`)

  for (const point of ["FB-03", "FB-04"]) {
    await rowOf(lecturer, FEEDBACK, point)
      .getByRole("button", { name: "Close", exact: true })
      .click()
    await dialog(lecturer)
      .getByRole("button", { name: `Close ${point}` })
      .click()
    await expect(dialog(lecturer)).toHaveCount(0)
    await expect(rowOf(lecturer, FEEDBACK, point)).toContainText("Closed")
  }

  for (const id of CHAPTER_IDS.slice(6)) {
    await lecturer.goto(`${project.path}/tools/${toolIdOf("03H", id)}`)
    await button(lecturer, "Approve").click()
    await dialog(lecturer).getByRole("button", { name: "Approve" }).click()
    await expect(dialog(lecturer)).toHaveCount(0)
    await expect(button(lecturer, "Approve")).toHaveCount(0)
  }

  // Nobody else finds it, IMHOGEN's staff included.
  const others = await browser.newContext()
  const stranger = await others.newPage()

  await signIn(stranger, staff.email, "Supervisors to confirm or replace")
  await stranger.goto(lock)
  await expect(
    stranger.getByRole("heading", { name: "Page not found" })
  ).toBeVisible()
  await others.close()

  // The release list, the signatures and the submission.
  await page.goto(phase)

  for (const id of ["G-8.1", "G-8.2", "G-8.3", "T-1", "T-2"]) {
    await expect(rowOf(page, "Checks", id)).toContainText("Passed")
  }

  await expect(
    table(page, "Release list").getByRole("radio", {
      name: "Checked",
      exact: true,
    })
  ).toHaveCount(3)

  for (const id of ["REL-01", "REL-02", "REL-03"]) {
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
    "Tag parity, hours and thesis",
    "Process, equipment and work instructions",
    "Capacity or utilities, hazards and simulation",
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

  // The final approval, which waits for the closing fee where payments can be taken.
  await withDatabase((database) => settleClosingFee(database, project.id))
  await lecturer.goto(phase)
  await button(lecturer, "Give final approval").click()
  await dialog(lecturer)
    .getByRole("button", { name: "Give final approval" })
    .click()
  await expect(lecturer.getByRole("heading", { level: 1 })).toHaveText(
    "Phases to review"
  )
  await theirs.close()

  // Finished: the checklist says so, and no page asks for the fee.
  await page.goto(lock)

  for (const id of ["ARC-01", "ARC-02", "ARC-03", "ARC-05", "ARC-06"]) {
    await expect(rowOf(page, CHECKLIST, id)).toContainText("Done")
  }

  await expect(rowOf(page, CHECKLIST, "ARC-04")).toContainText("Optional")

  for (const path of [lock, phase, project.path, `${project.path}/thesis`]) {
    await page.goto(path)
    await expect(page.getByRole("heading").first()).toBeVisible()
    await expect(page.locator("main")).not.toContainText(/closing fee/i)
  }

  await page.goto(project.path)
  await expect(
    page.locator("main").getByText("Finished", { exact: true }).first()
  ).toBeVisible()
  await fitsAPhone(page, [lock, `${project.path}/portfolio`])

  // The leader shares the page, and a visitor opens it.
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

  // Nobody agreed to be named, and nobody's phone or email is ever there.
  const html = await visitor.content()

  const named = await withDatabase((database) =>
    database
      .select({ name: people.name, email: people.email })
      .from(people)
      .where(eq(people.id, leader.id))
  )

  expect(html).not.toContain(named[0]!.name)
  expect(html).not.toContain(named[0]!.email)
  expect(html).not.toContain(supervisor.email)
  expect(html).not.toMatch(/\+233/)
  await outside.close()
})

test("an existing line logs its hours with the keyboard alone, and has nothing to type for P3 to P5", async ({
  page,
}) => {
  const made = await makeProcessProject()
  const { project, leader } = made
  const lock = `${project.path}/tools/${VAULT_LOCK}`

  await reachClosing(made, "AC-PR-A")
  await signIn(page, leader.email)
  await open(page, lock, "P8.3 Portfolio & Vault Lock")

  for (const [row, name] of [
    [4, "P3 "],
    [5, "P4 "],
    [6, "P5 "],
  ] as const) {
    await expect(rowOf(page, HOURS, name)).toContainText("Not needed")
    await expect(cell(page, "Actual Hrs", row)).toHaveCount(0)
  }

  await expect(rowOf(page, MACHINES, "Abrasive Drum Peeler")).toContainText(
    "Waiting list"
  )
  await expect(table(page, HOURS).getByRole("combobox")).toHaveCount(5)

  for (const row of [1, 2, 3, 7, 8]) {
    await type(
      page,
      cell(page, "Primary calibration finding", row),
      `Finding ${row}`
    )
    await type(page, cell(page, "Est. Hrs", row), "10")
    await type(page, cell(page, "Actual Hrs", row), "11")
    await pick(page, cell(page, "Cycle Rating", row), "Slight Over")
  }

  await expect(total(page, "Estimated hours")).toHaveText("50")
  await expect(total(page, "Variance")).toHaveText("+5 h")
  await expect(total(page, "Variance (%)")).toHaveText("+10.0%")
  await expect(total(page, "Estimate")).toHaveText("Within 10%")
  await keepsHours(project.id, 8, "rating", "Slight Over")

  await page.reload()
  await expect(cell(page, "Primary calibration finding", 8)).toHaveValue(
    "Finding 8"
  )
  await page.goto(`${project.path}/phases/03H`)
  await expect(rowOf(page, "Checks", "G-8.3")).toContainText("5 of 5")
  await fitsAPhone(page, [lock])
})
