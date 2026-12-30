import {
  makePerson,
  makeSubmittedPhase,
  newEmail,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const TEAMS = "/supervisors/teams"

const PHONE = { width: 375, height: 812 }

const TO_CONFIRM = "Supervisors to confirm"

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const dialog = (page: Page) => page.getByRole("dialog")

const send = (page: Page) =>
  dialog(page).getByRole("button", { name: "Replace and invite" })

const notFound = (page: Page) =>
  expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible()

// Narrowed to this test's own project, as others run at the same time.
const openTeams = (page: Page, title: string) =>
  page.goto(`${TEAMS}?q=${encodeURIComponent(title)}`)

async function fillPerson(page: Page, person: { name: string; email: string }) {
  await dialog(page).getByLabel("Name").fill(person.name)
  await dialog(page).getByLabel("Email").fill(person.email)
  await dialog(page).getByLabel("Job title and company").fill("Engineer")
}

test("IMHOGEN replaces a supervisor, who declines, and the next one finds the phase", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor, staff } = await makeSubmittedPhase()

  const [first, second] = await Promise.all([
    makePerson("Dr. Efua Quaye", { persona: "lecturer" }),
    makePerson("Ing. Yaa Boakye", { persona: "lecturer" }),
  ])

  await signIn(page, staff.email, TO_CONFIRM)
  await page.getByRole("link", { name: "Teams", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: "Teams and supervisors" })
  ).toBeVisible()
  await openTeams(page, project.title)
  await expect(row(page, project.title)).toContainText("In place")

  await page.getByRole("button", { name: `Replace ${supervisor.name}` }).click()
  await send(page).click()

  for (const missing of [
    "Choose a reason.",
    "Say what happened.",
    "Enter the supervisor's full name.",
    "Enter a full email address.",
    "Enter their title.",
  ]) {
    await expect(dialog(page)).toContainText(missing)
  }

  await dialog(page).getByLabel("Reason").focus()
  await page.keyboard.press("Enter")
  // It was submitted today.
  await expect(
    page.getByRole("option", { name: /Does not answer/ })
  ).toHaveAttribute("aria-disabled", "true")
  await page.keyboard.press("Enter")
  await dialog(page)
    .getByLabel(/^What happened/)
    .fill("Moved abroad in secret.")
  await fillPerson(page, { name: "Esi Mansah", email: leader.email })
  await send(page).click()
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This person cannot supervise. Their email, phone or account matches a student in Academy."
  )

  await fillPerson(page, first)
  await send(page).press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(row(page, project.title)).toContainText(
    `Waiting for ${first.name} to accept`
  )
  await expect(
    page.getByRole("button", {
      name: `Choose someone else for ${project.title}`,
    })
  ).toBeFocused()

  const team = await browser.newPage()

  await signIn(team, leader.email)
  await team.goto(`${project.path}/team`)
  await expect(
    team.getByRole("region", { name: "Supervisor", exact: true })
  ).toContainText("Pending")
  await expect(
    team.getByRole("region", { name: "Earlier supervisors" })
  ).toContainText(supervisor.name)
  await expect(team.locator("main")).not.toContainText("abroad")
  await expect(team.getByRole("button", { name: /Invite s/ })).toHaveText(
    "Invite student"
  )

  const declines = await browser.newPage()

  await signIn(declines, first.email)
  await declines.goto("/invitations")
  await declines.getByRole("button", { name: /^Decline/ }).click()
  await expect(declines.getByRole("button", { name: /^Decline/ })).toHaveCount(
    0
  )

  await page.reload()
  await expect(row(page, project.title)).toContainText(`${first.name} declined`)
  await page.getByRole("button", { name: /^Choose someone else/ }).click()
  await expect(dialog(page).getByLabel("Reason")).toHaveCount(0)
  await fillPerson(page, second)
  await send(page).click()
  await expect(dialog(page)).toBeHidden()

  const accepts = await browser.newPage()

  await signIn(accepts, second.email)
  await accepts.goto("/invitations")

  // The only one there is, so its Accept is the main button: the ink is its ground.
  const accept = accepts.getByRole("button", { name: /^Accept/ })

  await expect(accept).toHaveCSS(
    "background-color",
    await accepts
      .getByRole("heading", { level: 1 })
      .evaluate((title) => getComputedStyle(title).color)
  )
  await accept.click()
  await expect(
    accepts.getByRole("heading", { name: "Phases to review" })
  ).toBeVisible()
  await expect(row(accepts, project.title)).toContainText("P1")
})

test("a team's own people get Page not found, and so does the old supervisor", async ({
  page,
  browser,
}) => {
  const { leader, supervisor } = await makeSubmittedPhase()

  await signIn(page, leader.email)
  await page.goto(TEAMS)
  await notFound(page)

  const other = await browser.newPage()

  await signIn(other, supervisor.email)
  await other.goto(TEAMS)
  await notFound(other)
})

test("each row is a card on a phone, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, staff } = await makeSubmittedPhase()

  await page.setViewportSize(PHONE)
  await signIn(page, staff.email, TO_CONFIRM)
  await openTeams(page, project.title)
  await expect(row(page, project.title)).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)

  await page.getByRole("button", { name: /^Replace/ }).click()
  await dialog(page).getByLabel("Email").fill(newEmail())
  expect(await sidewaysScroll(page)).toBe(0)

  await page.keyboard.press("Escape")
  await openTeams(page, "no such team")
  await expect(page.getByText("No teams match the search")).toBeVisible()
})
