import {
  joinProject,
  makePerson,
  makeReadyProject,
  NEXT_YEAR,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const dialog = (page: Page) => page.getByRole("dialog")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const field = (page: Page, name: string) =>
  dialog(page).getByLabel(name, { exact: true })

const save = (page: Page) => dialog(page).getByRole("button", { name: "Save" })

const button = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true })

const menuLink = (page: Page) =>
  page.getByRole("link", { name: "Meetings", exact: true })

async function pickDay(page: Page, year: string) {
  await field(page, "Date").click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByRole("combobox").last().selectOption(year)
  await calendar.getByRole("combobox").first().selectOption({ label: "Mar" })
  await calendar.getByRole("button", { name: /March 16th/ }).click()
  await expect(field(page, "Date")).toContainText(`16 Mar ${year}`)
}

test("the leader plans a meeting, changes it and confirms it, and the others read it", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeReadyProject()

  const [student, observer] = await Promise.all([
    makePerson("Kofi Boateng"),
    makePerson("Dr. Akua Sarfo", { persona: "lecturer" }),
  ])

  await joinProject(project.id, leader, student, "student")
  await joinProject(project.id, leader, observer, "observer")

  // Academy Free has no meetings.
  await putOnPlan(project.workspace.id, "academy_free")
  await signIn(page, leader.email)
  await page.goto(`${project.path}/meetings`)
  await expect(page.getByText("Page not found")).toBeVisible()
  await page.goto(`${project.path}/calendar`)
  await expect(
    page.getByRole("link", { name: "Calendar", exact: true })
  ).toBeVisible()
  await expect(menuLink(page)).toHaveCount(0)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.reload()
  await menuLink(page).click()
  await expect(box(page, "Upcoming")).toContainText("No upcoming meetings")
  await expect(box(page, "Past")).toContainText("No past meetings")

  // Nothing is filled in: each required field says so, and the first has the focus.
  await button(page, "Plan a meeting").press("Enter")
  await save(page).press("Enter")

  for (const name of ["Title", "Date", "Start", "End", "Link"]) {
    await expect(field(page, name)).toHaveAttribute("aria-invalid", "true")
  }

  // The date is marked with the same red edge as the other empty fields, once the edges
  // have come to their colour. The title has the focus, which adds to its own.
  const edgeOf = (name: string) =>
    field(page, name).evaluate((input) => getComputedStyle(input).borderColor)

  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .flatMap((moving) =>
          moving instanceof CSSTransition ? [moving.finished] : []
        )
    )
  )
  expect(await edgeOf("Date")).toBe(await edgeOf("Link"))

  await expect(field(page, "Title")).toBeFocused()

  await field(page, "Title").fill("P1 specification review")
  await pickDay(page, "2020")
  await field(page, "Start").fill("10:00")
  await field(page, "End").fill("09:00")
  await field(page, "Link").fill("http://meet.example/p1")
  await save(page).click()
  await expect(
    dialog(page).getByText("The end must be after the start.")
  ).toBeVisible()
  await expect(
    dialog(page).getByText("The start has passed. Pick a later time.")
  ).toBeVisible()
  await expect(
    dialog(page).getByText("Enter a link that starts with https://")
  ).toBeVisible()

  // A message goes with its mistake, also when another field put it right.
  await pickDay(page, String(NEXT_YEAR))
  await expect(dialog(page).getByText(/The start has passed/)).toHaveCount(0)
  await field(page, "Start").fill("08:00")
  await expect(dialog(page).getByText(/The end must be/)).toHaveCount(0)
  await field(page, "Link").fill("https://meet.example/p1")
  await expect(dialog(page).getByText(/Enter a link/)).toHaveCount(0)

  // Whoever plans is always invited, and nobody else has to be.
  await expect(
    dialog(page).getByRole("checkbox", { name: /^Esi Mansah/ })
  ).toBeDisabled()

  const others = [
    dialog(page).getByRole("checkbox", { name: /^Kofi Boateng/ }),
    dialog(page).getByRole("checkbox", { name: /^Dr. K. Mensah-Bonsu/ }),
  ]

  await expect(
    dialog(page).getByRole("checkbox", { name: /^Dr. Akua Sarfo/ })
  ).toHaveCount(0)

  for (const other of others) {
    await expect(other).toBeChecked()
    await other.click()
  }

  await save(page).click()
  await expect(
    dialog(page).getByText("Pick at least two people.")
  ).toBeVisible()
  await others[0]!.click()
  await expect(dialog(page).getByText("Pick at least two people.")).toHaveCount(
    0
  )
  await others[1]!.click()
  await save(page).click()
  await expect(dialog(page)).toBeHidden()
  await expect(button(page, "Plan a meeting")).toBeFocused()

  const row = box(page, "Upcoming").getByRole("row", {
    name: /P1 specification review/,
  })

  await expect(row).toContainText("08:00 - 09:00")
  await expect(row).toContainText("Planned")

  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 1440, height: 900 })

  const observing = await (await browser.newContext()).newPage()

  await signIn(observing, observer.email)
  await observing.goto(`${project.path}/meetings`)
  await expect(box(observing, "Upcoming")).toContainText("No upcoming meetings")

  await row.getByRole("link").click()
  await expect(
    page.getByRole("heading", { name: "P1 specification review", level: 1 })
  ).toBeVisible()

  const address = page.url()

  await observing.goto(address)
  await expect(observing.getByText("Page not found")).toBeVisible()

  await button(page, "Change").click()
  await expect(field(page, "Title")).toHaveValue("P1 specification review")
  await dialog(page).getByRole("radio", { name: "In person" }).click()
  await save(page).click()
  await expect(dialog(page).getByText("Enter the place.")).toBeVisible()
  await expect(field(page, "Place")).toBeFocused()
  await field(page, "Place").fill("Mechanical lab 2")
  await dialog(page).getByRole("radio", { name: "Online" }).click()
  await save(page).click()
  await expect(dialog(page)).toBeHidden()
  await expect(button(page, "Change")).toBeFocused()

  await button(page, "Confirm meeting").click()

  const question = page.getByRole("alertdialog")

  await expect(question).toContainText(
    "3 people get an invitation, and draft minutes start."
  )
  await question.getByRole("button", { name: "Confirm meeting" }).click()
  await expect(question).toBeHidden()

  const state = page
    .getByRole("main")
    .locator(".look-state")
    .filter({ hasText: /^Confirmed$/ })

  await expect(state).toBeVisible()
  await expect(state).toBeFocused()
  await expect(button(page, "Confirm meeting")).toHaveCount(0)
  await expect(button(page, "Delete")).toHaveCount(0)

  await box(page, "Minutes")
    .getByRole("link", { name: "P1 specification review" })
    .click()

  const panel = dialog(page)

  await expect(
    panel.getByRole("heading", { name: "P1 specification review" })
  ).toBeVisible({ timeout: 15_000 })
  await expect(panel).toContainText("Draft")

  for (const { name } of [leader, student, supervisor]) {
    await expect(panel.getByText(name).first()).toBeAttached()
  }

  await observing.goto(address)
  await expect(
    observing.getByRole("heading", { name: "P1 specification review" })
  ).toBeVisible()
  await expect(
    observing.locator(".look-detail-says", { hasText: "Online" })
  ).toBeVisible()
  await expect(observing.getByText("meet.example")).toHaveCount(0)
  await expect(box(observing, "Minutes")).toHaveCount(0)

  // Another student reads the link and has no button.
  const reading = await (await browser.newContext()).newPage()

  await signIn(reading, student.email)
  await reading.goto(address)
  await expect(
    reading.getByRole("link", { name: "https://meet.example/p1" })
  ).toBeVisible()
  await expect(reading.getByRole("main").getByRole("button")).toHaveCount(0)
})

test("the supervisor plans a kick-off with every student, and deletes it", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeReadyProject()
  const student = await makePerson("Kofi Boateng")

  await joinProject(project.id, leader, student, "student")
  await putOnPlan(project.workspace.id, "studio_ai")
  await signIn(page, supervisor.email, "Your projects")
  await page.goto(`${project.path}/meetings`)
  await button(page, "Plan a meeting").click()

  const kofi = dialog(page).getByRole("checkbox", { name: /^Kofi Boateng/ })

  await kofi.click()
  await expect(kofi).not.toBeChecked()

  // A kick-off needs everyone. Another kind has the people that were picked again.
  await field(page, "Kind of meeting").click()
  await page
    .getByRole("option", { name: "Sprint Cycle & Team Kick-Off" })
    .click()
  await expect(kofi).toBeChecked()
  await expect(kofi).toBeDisabled()
  await field(page, "Kind of meeting").click()
  await page
    .getByRole("option", { name: "Weekly Design Huddle & Lab Sync" })
    .click()
  await expect(kofi).not.toBeChecked()

  await field(page, "Kind of meeting").click()
  await page
    .getByRole("option", { name: "Sprint Cycle & Team Kick-Off" })
    .click()
  await field(page, "Title").fill("Team kick-off")
  await pickDay(page, String(NEXT_YEAR))
  await field(page, "Start").fill("10:00")
  await field(page, "End").fill("11:00")
  await field(page, "Link").fill("https://meet.example/kick-off")

  // Somebody joins while the dialog is open. It says so, offers them, and keeps the rest.
  const late = await makePerson("Naa Lamptey")

  await joinProject(project.id, leader, late, "student")
  await save(page).click()
  await expect(
    dialog(page).getByText("A kick-off needs every student. Change the people.")
  ).toBeVisible()
  await expect(
    dialog(page).getByRole("checkbox", { name: /^Naa Lamptey/ })
  ).toBeChecked()
  await expect(field(page, "Title")).toHaveValue("Team kick-off")
  await expect(
    dialog(page).getByText("A kick-off needs every student. Change the people.")
  ).toBeVisible()
  await save(page).click()
  await expect(dialog(page)).toBeHidden()

  await box(page, "Upcoming")
    .getByRole("link", { name: "Team kick-off" })
    .click()
  await button(page, "Delete").click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click()
  await page.waitForURL(new RegExp(`${project.path}/meetings$`))
  await expect(box(page, "Upcoming")).toContainText("No upcoming meetings")
})
