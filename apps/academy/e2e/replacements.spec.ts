import {
  leaveUnanswered,
  makePerson,
  makeSubmittedPhase,
  newEmail,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const WAITING_LIST = "/supervisors"

const TO_CONFIRM = "Supervisors to confirm or replace"

const PHONE = { width: 375, height: 812 }

const LAPTOP = { width: 1280, height: 900 }

const WRITTEN = "We called twice and wrote on Monday."

const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text })

const dialog = (page: Page) => page.getByRole("dialog")

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

// The list's own row. The project may be in Decided too.
const toReplace = (page: Page, project: string) =>
  box(page, "Supervisors to replace")
    .getByRole("row")
    .filter({ hasText: project })

async function ask(page: Page, suggested?: { name: string; email: string }) {
  await button(page, "Ask for a replacement").click()
  await dialog(page).getByLabel("Reason").click()
  await page.getByRole("option", { name: "Has left" }).click()
  await dialog(page)
    .getByLabel(/^What happened/)
    .fill(WRITTEN)

  if (suggested) {
    await dialog(page).getByLabel(/Name/).fill(suggested.name)
    await dialog(page).getByLabel(/Email/).fill(suggested.email)
  }

  await dialog(page).getByRole("button", { name: "Send request" }).click()
  await expect(dialog(page)).toBeHidden()
}

test("a student asks with a suggestion, IMHOGEN refuses, and the team reads why", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, analyst, supervisor, staff } = await makeSubmittedPhase()
  const suggested = { name: "Dr. Efua Quaye", email: newEmail() }

  await signIn(page, analyst.email)
  await page.goto(`${project.path}/team`)
  await button(page, "Ask for a replacement").click()
  await dialog(page).getByRole("button", { name: "Send request" }).click()
  await expect(dialog(page)).toContainText("Choose a reason.")
  await expect(dialog(page)).toContainText("Say what happened.")
  // It was submitted today, so its days are only counted.
  await expect(dialog(page)).toContainText("P1 has waited 0 of 5 working days")

  // One of the two alone is marked under the other, until it is empty again.
  await dialog(page).getByLabel(/Name/).fill(suggested.name)
  await expect(dialog(page).getByLabel(/Email/)).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await dialog(page).getByLabel(/Name/).fill("")
  await expect(dialog(page).getByLabel(/Email/)).toHaveAttribute(
    "aria-invalid",
    "false"
  )
  await dialog(page).getByLabel("Reason").focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("option", { name: /Does not answer/ })
  ).toHaveAttribute("aria-disabled", "true")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("option")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toBeHidden()

  await ask(page, suggested)
  await expect(button(page, "Withdraw request")).toBeFocused()
  await expect(box(page, "Supervisor")).toContainText("IMHOGEN")
  await expect(box(page, "Supervisor")).toContainText(suggested.email)

  const decides = await browser.newPage()

  await signIn(decides, staff.email, TO_CONFIRM)

  const waiting = toReplace(decides, project.title)

  await expect(waiting).toContainText(WRITTEN)
  await expect(waiting).toContainText(analyst.name)

  // Filled in with what the team said.
  await waiting
    .getByRole("button", { name: `Replace ${supervisor.name}`, exact: true })
    .click()
  await expect(dialog(decides).getByLabel("Reason")).toHaveText(/Has left/)
  await expect(dialog(decides).getByLabel(/^What happened/)).toHaveValue(
    WRITTEN
  )
  await expect(dialog(decides).getByLabel("Email")).toHaveValue(suggested.email)
  await decides.keyboard.press("Escape")

  await waiting
    .getByRole("button", { name: `Refuse to replace ${supervisor.name}` })
    .click()
  await dialog(decides).getByRole("button", { name: "Refuse" }).click()
  await expect(dialog(decides)).toContainText(
    "Say why, so the team knows what to do."
  )
  await dialog(decides)
    .getByLabel(/^Reason/)
    .fill("She is back on Monday.")
  await dialog(decides).getByRole("button", { name: "Refuse" }).click()
  await expect(dialog(decides)).toBeHidden()
  await expect(waiting).toHaveCount(0)
  await expect(
    box(decides, "Decided").getByRole("row").filter({ hasText: project.title })
  ).toContainText(["Not replaced"])

  await page.reload()
  await expect(box(page, "Supervisor")).toContainText("Not replaced")
  await expect(box(page, "Supervisor")).toContainText("She is back on Monday.")
  await expect(button(page, "Ask for a replacement")).toBeVisible()
})

test("the supervisor sees that the team asked, and asks to stop, which nobody can refuse", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor, staff } = await makeSubmittedPhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/team`)
  await ask(page)

  const supervises = await browser.newPage()

  await signIn(supervises, supervisor.email)
  await supervises.goto(`${project.path}/team`)
  await expect(box(supervises, "Supervisor")).toContainText("Has left")
  await expect(supervises.locator("main")).not.toContainText(WRITTEN)

  await button(supervises, "Ask to stop").click()
  await expect(
    supervises.getByRole("heading", {
      name: `Stop supervising ${project.title}?`,
    })
  ).toBeVisible()
  await dialog(supervises).getByLabel(/^Why/).fill("My sabbatical starts.")
  await dialog(supervises).getByRole("button", { name: "Ask to stop" }).click()
  await expect(button(supervises, "Withdraw request")).toBeFocused()

  const decides = await browser.newPage()

  await signIn(decides, staff.email, TO_CONFIRM)

  const waiting = toReplace(decides, project.title)

  await expect(waiting).toContainText("Asked to stop")
  await expect(waiting).toContainText("My sabbatical starts.")
  await expect(waiting.getByRole("button")).toHaveText(["Replace"])

  await page.reload()
  await expect(page.locator("main")).not.toContainText("sabbatical")
  await expect(button(page, "Withdraw request")).toHaveCount(0)

  await button(supervises, "Withdraw request").press("Enter")
  await supervises
    .getByRole("alertdialog")
    .getByRole("button", { name: "Withdraw request" })
    .click()
  await expect(button(supervises, "Ask to stop")).toBeFocused()

  await decides.reload()
  await expect(waiting).toHaveCount(0)
})

test("after a decline the status is in view on Teams at 1280px, and nothing scrolls sideways on a phone", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor, staff } = await makeSubmittedPhase()
  const chosen = await makePerson("Dr. Efua Quaye", { persona: "lecturer" })
  const teams = `${WAITING_LIST}/teams?q=${encodeURIComponent(project.title)}`

  await page.setViewportSize(LAPTOP)
  await signIn(page, staff.email, TO_CONFIRM)

  const team = await browser.newPage()

  await signIn(team, leader.email)
  await team.goto(`${project.path}/team`)
  await ask(team, chosen)

  await page.goto(teams)
  await expect(row(page, project.title)).toContainText("Replacement asked")
  await page
    .getByRole("button", { name: `Replace ${supervisor.name}`, exact: true })
    .click()
  await dialog(page).getByLabel("Job title and company").fill("Engineer")
  await dialog(page).getByRole("button", { name: "Replace and invite" }).click()
  await expect(dialog(page)).toBeHidden()

  const declines = await browser.newPage()

  await signIn(declines, chosen.email)
  await declines.goto("/invitations")
  await declines.getByRole("button", { name: /^Decline/ }).click()
  await expect(declines.getByRole("button", { name: /^Decline/ })).toHaveCount(
    0
  )

  await page.reload()

  const status = await row(page, project.title)
    .getByText(`${chosen.name} declined`)
    .boundingBox()

  const decision = await row(page, project.title)
    .getByRole("cell")
    .last()
    .boundingBox()

  expect(status!.x + status!.width).toBeLessThanOrEqual(decision!.x)

  await page.goto(WAITING_LIST)
  await expect(toReplace(page, project.title)).toContainText(
    `${chosen.name} declined`
  )
  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBe(0)

  await team.setViewportSize(PHONE)
  await team.reload()
  await expect(box(team, "Supervisor")).toContainText(`${chosen.name} declined`)
  await expect(button(team, "Suggest someone")).toBeVisible()
  await expect(button(team, "Withdraw request")).toHaveCount(0)
  expect(await sidewaysScroll(team)).toBe(0)
})

test("no answer from the chosen supervisor is on every page, until they accept after all", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, supervisor, staff } = await makeSubmittedPhase()
  const chosen = await makePerson("Dr. Efua Quaye", { persona: "lecturer" })
  const teams = `${WAITING_LIST}/teams?q=${encodeURIComponent(project.title)}`
  const noAnswer = `No answer from ${chosen.name}`

  await page.setViewportSize(LAPTOP)
  await signIn(page, staff.email, TO_CONFIRM)
  await page.goto(teams)
  await page
    .getByRole("button", { name: `Replace ${supervisor.name}`, exact: true })
    .click()
  await dialog(page).getByLabel("Reason").click()
  await page.getByRole("option", { name: "Has left" }).click()
  await dialog(page)
    .getByLabel(/^What happened/)
    .fill(WRITTEN)
  await dialog(page).getByLabel("Name").fill(chosen.name)
  await dialog(page).getByLabel("Email").fill(chosen.email)
  await dialog(page).getByLabel("Job title and company").fill("Engineer")
  await dialog(page).getByRole("button", { name: "Replace and invite" }).click()
  await expect(dialog(page)).toBeHidden()

  await leaveUnanswered(project.id)
  await page.goto(WAITING_LIST)

  const waiting = toReplace(page, project.title)

  const choose = waiting.getByRole("button", {
    name: `Choose someone else for ${project.title}`,
  })

  await expect(waiting).toContainText(noAnswer)
  await expect(waiting.getByText("None", { exact: true })).toBeVisible()
  await expect(waiting.getByRole("button")).toHaveCount(1)

  // With the keyboard alone, and back to the button.
  await choose.focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("heading", { name: "Choose someone else?" })
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toBeHidden()
  await expect(choose).toBeFocused()

  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBe(0)

  await page.goto(teams)
  await expect(row(page, project.title)).toContainText(noAnswer)
  // They may still accept.
  await expect(row(page, project.title)).toContainText(chosen.email)
  expect(await sidewaysScroll(page)).toBe(0)

  const team = await browser.newPage({ viewport: PHONE })

  await signIn(team, leader.email)
  await team.goto(`${project.path}/team`)
  await expect(box(team, "Supervisor")).toContainText(noAnswer)
  await expect(button(team, "Suggest someone")).toBeVisible()
  await expect(button(team, "Withdraw request")).toHaveCount(0)
  await expect(button(team, "Invite someone else")).toHaveCount(0)
  expect(await sidewaysScroll(team)).toBe(0)

  const accepts = await browser.newPage()

  await signIn(accepts, chosen.email)
  await accepts.goto("/invitations")
  await accepts.getByRole("button", { name: /^Accept/ }).click()
  await expect(accepts).toHaveURL(/\/reviews$/)

  await page.reload()
  await expect(row(page, project.title)).toContainText("In place")
})
