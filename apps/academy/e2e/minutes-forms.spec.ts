import {
  makeCompletePhase,
  makePerson,
  makeProject,
  makeSubmittedPhase,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const DISCOVERY = "Stakeholder & Problem Discovery"

const KICKOFF = "Sprint Cycle & Team Kick-Off"

const HUDDLE = "Weekly Design Huddle & Lab Sync"

const REVIEW = "Technical & Stage-Gate Review"

const DEFENSE = "Lecturer Critique & Defense"

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

const choice = (page: Page) => page.getByRole("dialog", { name: "New minutes" })

const cell = (page: Page, column: string, row: number) =>
  panel(page).getByLabel(`${column}, row ${row}`, { exact: true })

const box = (page: Page, name: string) =>
  panel(page).getByRole("region", { name, exact: true })

const saved = (page: Page) =>
  expect(panel(page).getByText("✓ Saved")).toBeVisible()

const pick = async (page: Page, column: string, option: string) => {
  await cell(page, column, 1).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

async function openNew(page: Page) {
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Minutes", exact: true })
    .click()
  await panel(page).getByRole("button", { name: "New minutes" }).click()
}

async function create(page: Page, form: string) {
  await choice(page).getByRole("radio", { name: form }).click()
  await choice(page).getByRole("button", { name: "Create" }).click()
  await expect(panel(page).getByLabel("Title")).toHaveValue(form)
}

test("the forms are listed with the usual one ticked, and a discovery is filled in", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await openNew(page)
  await expect(choice(page).getByRole("radio")).toHaveCount(6)
  await expect(
    choice(page).getByRole("radio", { name: DISCOVERY })
  ).toBeChecked()

  // With the keyboard alone: the ticked form has the focus, and Create is next.
  await expect(
    choice(page).getByRole("radio", { name: DISCOVERY })
  ).toBeFocused()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(panel(page).getByLabel("Title")).toHaveValue(DISCOVERY)
  await expect(
    panel(page).getByRole("button", { name: "All minutes" })
  ).toBeFocused()

  await panel(page).getByLabel("Start", { exact: false }).first().fill("09:00")
  await panel(page).getByLabel("End", { exact: false }).first().fill("10:00")
  await cell(page, "Agenda Topic", 1).fill("ab")

  const short = panel(page).getByText("Enter at least 3 characters.")

  await expect(short).toBeVisible()
  await cell(page, "Agenda Topic", 1).fill("Hygiene")
  await expect(short).toHaveCount(0)
  await cell(page, "Time (min)", 1).fill("65")

  const tooLong = panel(page).getByText(
    "The agenda takes 65 minutes, but the meeting lasts 60."
  )

  await expect(tooLong).toBeVisible()
  await cell(page, "Time (min)", 1).fill("60")
  await expect(tooLong).toHaveCount(0)
  await expect(box(page, "Discovery topics totals")).toContainText("Add items")
  await panel(page).getByLabel("Primary Outcome").fill("Four constraints")
  await saved(page)
  await page.reload()
  await expect(cell(page, "Agenda Topic", 1)).toHaveValue("Hygiene")
  await expect(panel(page).getByLabel("Primary Outcome")).toHaveValue(
    "Four constraints"
  )
})

test("a kick-off is the usual form over the calendar during the setup, and lists the route's issues", async ({
  page,
}) => {
  test.slow()

  const leader = await makePerson("Kwaku Boateng")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/calendar`)
  await openNew(page)
  await expect(choice(page).getByRole("radio", { name: KICKOFF })).toBeChecked()
  await page.goto(`${project.path}/team`)
  await openNew(page)
  await expect(
    choice(page).getByRole("radio", { name: DISCOVERY })
  ).toBeChecked()
  await create(page, KICKOFF)

  await cell(page, "Issue ID", 1).click()

  const search = page.getByRole("combobox", { name: "Search issues" })
  const issue = page.getByRole("option", { name: /^PD-201 Model 7-Stage/ })

  await search.fill("PR-101")
  await expect(page.getByRole("option")).toHaveCount(0)
  await search.fill("pd-201")
  await expect(issue).toBeVisible()
  await search.fill("trfp")
  await issue.click()
  await cell(page, "Assigned Role", 1).click()
  await page.getByRole("checkbox", { name: "CA CAD" }).click()
  await page.getByRole("checkbox", { name: "DE Design Lead" }).click()
  await page.keyboard.press("Escape")
  await pick(page, "Objectives Clear?", "Yes")
  await expect(box(page, "Sprint goals totals")).toContainText("1 of 1 clear")
  await expect(box(page, "Sprint goals totals")).toContainText("Unblock first")
  await saved(page)
  await page.reload()
  await expect(cell(page, "Issue ID", 1)).toContainText("PD-201 Model 7-Stage")
  await expect(box(page, "Sprint goals *")).toContainText("DE")
  await expect(box(page, "Sprint goals *")).toContainText("CA")
  await expect(cell(page, "Objectives Clear?", 1)).toContainText("Yes")

  // One picked by mistake is let go, and the rest of its row stays.
  await cell(page, "Issue ID", 1).click()
  await page.getByRole("option", { name: "No issue" }).click()
  await expect(cell(page, "Issue ID", 1)).not.toContainText("PD-201")
  await saved(page)
  await page.reload()
  await expect(cell(page, "Objectives Clear?", 1)).toContainText("Yes")
  await expect(cell(page, "Issue ID", 1)).not.toContainText("PD-201")
  await cell(page, "Issue ID", 1).click()
  await expect(search).toBeVisible()
  await expect(page.getByRole("option", { name: "No issue" })).toHaveCount(0)
})

test("undo and redo leave the supervisor's sign-off as it is", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeSubmittedPhase()
  const response = cell(page, "Student Team Response / Evidence", 1)
  const signOff = cell(page, "Supervisor Sign-Off", 1)
  const undo = panel(page).getByRole("button", { name: "Undo", exact: true })

  await signIn(page, supervisor.email)
  await page.goto(project.path)
  await openNew(page)
  await create(page, DEFENSE)

  // Alone it is no step.
  await pick(page, "Supervisor Sign-Off", "Approved")
  await expect(undo).toBeDisabled()
  await pick(page, "Supervisor Sign-Off", "Pending")

  await response.fill("0.84 vs 0.52")
  await pick(page, "Supervisor Sign-Off", "Approved")
  await saved(page)
  await page.keyboard.press("ControlOrMeta+z")
  await expect(response).toHaveValue("")
  await expect(signOff).toContainText("Approved")
  await page.keyboard.press("ControlOrMeta+Shift+z")
  await expect(response).toHaveValue("0.84 vs 0.52")
  await expect(signOff).toContainText("Approved")
  await page.keyboard.press("ControlOrMeta+z")
  await expect(response).toHaveValue("")
  await page.keyboard.press("ControlOrMeta+s")
  await saved(page)

  await page.reload()
  await expect(response).toHaveValue("")
  await expect(signOff).toContainText("Approved")
})

test("only the supervisor signs off a defense, and a student's change takes it back", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeSubmittedPhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await openNew(page)
  await expect(choice(page).getByRole("radio", { name: REVIEW })).toBeChecked()
  await create(page, DEFENSE)

  const response = "Student Team Response / Evidence"
  const signOff = "Supervisor Sign-Off"

  await expect(cell(page, signOff, 1)).toHaveText("Pending")
  await cell(page, response, 1).fill("0.84 vs 0.52")
  await pick(page, "Revision Req?", "No")
  await saved(page)

  const other = await (await browser.newContext()).newPage()

  await signIn(other, supervisor.email)
  await other.goto(page.url())
  await pick(other, signOff, "Approved")
  await expect(box(other, "Critique and defense totals")).toContainText(
    "Approved"
  )
  await saved(other)
  await other.context().close()

  await page.reload()
  await expect(cell(page, signOff, 1)).toHaveText("Approved")
  await expect(cell(page, signOff, 1)).not.toHaveRole("combobox")
  await cell(page, response, 1).fill("0.84 vs 0.50")
  await expect(cell(page, signOff, 1)).toHaveText("Pending")
  await expect(box(page, "Critique and defense totals")).toContainText(
    "Revision or pending"
  )
  await saved(page)
  // The old text does not bring it back.
  await cell(page, response, 1).fill("0.84 vs 0.52")
  await expect(cell(page, signOff, 1)).toHaveText("Pending")
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`on a phone in ${colorScheme}, the huddle and the review scroll nothing sideways`, async ({
    browser,
  }) => {
    test.slow()

    const { project, leader } = await makeCompletePhase()
    const context = await browser.newContext({ viewport: PHONE, colorScheme })
    const page = await context.newPage()

    await signIn(page, leader.email)
    await page.goto(project.path)
    await page.getByRole("button", { name: "Menu", exact: true }).click()
    await page.getByRole("button", { name: "Minutes", exact: true }).click()

    for (const name of [HUDDLE, REVIEW]) {
      await panel(page).getByRole("button", { name: "New minutes" }).click()
      await create(page, name)

      const form = panel(page).getByRole("region", { name, exact: true })

      if (name === HUDDLE) {
        await pick(page, "Workstream / Member", "AN — Abena Darkoa")
        await pick(page, "Sync Status", "Blocked")
        await expect(box(page, "Workstreams totals")).toContainText(
          "Escalate blockers"
        )
      } else {
        await cell(page, "Goal-Oriented Agenda Item", 1).fill("Mesh")
        await pick(page, "Gate Status", "Pass")
        await expect(box(page, "Review items totals")).toContainText(
          "Review clear"
        )
      }

      await saved(page)
      expect(
        await form.evaluate((each) => each.scrollWidth - each.clientWidth)
      ).toBe(0)
      expect(await sidewaysScroll(page)).toBe(0)
      await panel(page).getByRole("button", { name: "All minutes" }).click()
    }

    await context.close()
  })
}
