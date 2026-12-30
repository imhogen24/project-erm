import { eq } from "drizzle-orm"

import { projectInvitations, projects } from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { inviteClient } from "@/server/clients/invite-client"
import { acceptInvitation } from "@/server/projects/answer-invitation"

import {
  PASSWORD,
  accountOf,
  asPerson,
  askToChange,
  confirmLink,
  fillSignIn,
  joinAs,
  makeApprovedPhase,
  makePerson,
  newEmail,
  putOnPlan,
  recordOf,
  reopenFirstPhase,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { openPerson } from "./support/frame"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const clientsBox = (page: Page) =>
  page.getByRole("region", { name: "Clients", exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const inviteButton = (page: Page) =>
  page.getByRole("button", { name: "Invite client" })

const sendButton = (page: Page) =>
  dialog(page).getByRole("button", { name: "Send invitation" })

test("Studio AI client invite, validation, observer hiding, acceptance, portal view, isolation and removal", async ({
  page,
  browser,
}) => {
  test.slow()

  const made = await makeApprovedPhase()
  const { project, leader, analyst, supervisor } = made

  // Reopen P1 for a change so P1 is approved v1 AND open for a change.
  await askToChange(project, leader, "Raise throughput to 180 kg/hr", {
    screen: DESIGN_BRIEF,
  })
  await reopenFirstPhase(made)

  // Add an observer to verify observers see Clients without emails or buttons.
  const observer = await makePerson("Kofi Observer", { persona: "lecturer" })

  await joinAs(project.id, observer.id, "Observer")

  // On Capstone Pro, Clients box is absent.
  await putOnPlan(project.workspace.id, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(`${project.path}/team`)
  await expect(
    page.getByRole("region", { name: "Observers", exact: true })
  ).toBeVisible()
  await expect(clientsBox(page)).toHaveCount(0)

  // On Studio AI, Clients box appears empty with Invite client.
  await putOnPlan(project.workspace.id, "studio_ai")
  await page.reload()
  await expect(clientsBox(page)).toContainText("No clients yet")

  // Keyboard flow: open dialog, submit empty, check aria-invalid, check duplicate refusal, then invite.
  await inviteButton(page).press("Enter")
  await sendButton(page).press("Enter")
  await expect(dialog(page).getByLabel("Name")).toHaveAttribute(
    "aria-invalid",
    "true"
  )
  await expect(dialog(page).getByLabel("Email")).toHaveAttribute(
    "aria-invalid",
    "true"
  )

  const client = await makePerson("Ama Sponsor", { setUp: false })

  // Refuses inviting an existing student or supervisor.
  await dialog(page).getByLabel("Name").fill(analyst.name)
  await dialog(page).getByLabel("Email").fill(analyst.email)
  await sendButton(page).press("Enter")
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This person is on the project or invited already."
  )

  await dialog(page).getByLabel("Email").fill(supervisor.email)
  await expect(dialog(page).getByRole("alert")).toHaveCount(0)
  await sendButton(page).press("Enter")
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This person is on the project or invited already."
  )

  // Invite the new client.
  await dialog(page).getByLabel("Name").fill(client.name)
  await dialog(page).getByLabel("Email").fill(client.email)
  await sendButton(page).press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(clientsBox(page)).toContainText(client.name)
  await expect(clientsBox(page)).toContainText("Pending")
  await expect(inviteButton(page)).toBeFocused()

  // Waiting client signs in -> lands straight on /invitations without /welcome.
  const clientCtx = await browser.newContext()
  const clientPage = await clientCtx.newPage()

  await clientPage.goto("/sign-in")
  await fillSignIn(clientPage, client.email, PASSWORD)
  await clientPage.waitForURL(/\/invitations$/, { timeout: 30_000 })
  await expect(clientPage.locator("main")).toContainText("As a client")
  await expect(
    clientPage.getByRole("link", { name: "Your projects" })
  ).toHaveCount(0)

  // Accept leads to /shared/<projectId>.
  await clientPage.getByRole("button", { name: /^Accept/ }).click()
  await clientPage.waitForURL(new RegExp(`/shared/${project.id}$`), {
    timeout: 30_000,
  })
  await expect(
    clientPage.getByRole("heading", { name: project.title, level: 1 })
  ).toBeVisible()
  await expect(
    clientPage.getByRole("region", { name: "Project", exact: true })
  ).toContainText(leader.name)
  await expect(
    clientPage.getByRole("region", { name: "Project", exact: true })
  ).toContainText(supervisor.name)

  const phasesBox = clientPage.getByRole("region", {
    name: "Phases",
    exact: true,
  })

  await expect(phasesBox).toContainText("P1 Brief and specifications")
  await expect(phasesBox).toContainText("Approved")
  await expect(phasesBox).toContainText("Not approved yet")
  await expect(phasesBox).not.toContainText("Open for a change")
  await expect(phasesBox).not.toContainText("In review")
  await expect(
    clientPage.getByRole("link", { name: "Your projects" })
  ).toHaveCount(0)
  await expect(clientPage.getByRole("link", { name: "Inbox" })).toHaveCount(0)

  // Check Shared with me tile, progress, light/dark, and 375px layout.
  await clientPage.getByRole("link", { name: "Shared with me" }).first().click()
  await clientPage.waitForURL(/\/shared$/, { timeout: 30_000 })
  await expect(clientPage.locator("main")).toContainText(project.title)
  await expect(clientPage.locator("main")).toContainText(
    "1 of 7 phases approved"
  )

  // Toggle dark mode and verify no sideways scroll at 375px.
  const you = await openPerson(clientPage)

  await you.getByRole("button", { name: /Light or dark mode/ }).click()
  await clientPage.keyboard.press("Escape")
  await clientPage.setViewportSize(PHONE)
  expect(await sidewaysScroll(clientPage)).toBeLessThanOrEqual(0)

  await clientPage.goto(`/shared/${project.id}`)
  expect(await sidewaysScroll(clientPage)).toBeLessThanOrEqual(0)

  // Foot link on Shared with me opens /welcome.
  await clientPage.goto("/shared")
  await clientPage
    .getByRole("link", { name: "Set up a student or lecturer account" })
    .click()
  await clientPage.waitForURL(/\/welcome$/, { timeout: 30_000 })
  await expect(
    clientPage.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible()

  // Client cannot open team addresses (sent to /welcome because un-set-up).
  const briefId = await recordOf(project.id, DESIGN_BRIEF)

  for (const blocked of [
    project.path,
    `${project.path}/team`,
    `${project.path}/work`,
    `${project.path}/phases/02A`,
    `${project.path}/tools/${DESIGN_BRIEF}`,
    `/api/records/${briefId}/pdf`,
    `/api/records/${briefId}/data`,
  ]) {
    await clientPage.goto(blocked)
    await expect(clientPage).toHaveURL(/\/welcome$/)
  }

  // Observer sees Clients box without emails and without buttons.
  const obsCtx = await browser.newContext()
  const obsPage = await obsCtx.newPage()

  await signIn(obsPage, observer.email)
  await obsPage.goto(`${project.path}/team`)
  await expect(clientsBox(obsPage)).toContainText(client.name)
  await expect(clientsBox(obsPage)).not.toContainText(client.email)
  await expect(
    clientsBox(obsPage).getByRole("button", { name: /Invite|Remove/ })
  ).toHaveCount(0)
  await obsCtx.close()

  // Leader cannot invite active client as observer either.
  await page.reload()
  await expect(clientsBox(page)).toContainText("Accepted")
  await page.getByRole("button", { name: "Invite observer" }).click()
  await dialog(page).getByLabel("Name").fill(client.name)
  await dialog(page).getByLabel("Email").fill(client.email)
  await sendButton(page).click()
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This person is on the project or invited already."
  )
  await page.keyboard.press("Escape")

  // 375px on Team page has no sideways scroll.
  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  // Leader removes client via keyboard.
  await page.getByRole("button", { name: `Remove ${client.name}` }).press("Enter")
  await expect(page.getByRole("alertdialog")).toContainText(
    `Remove ${client.name}?`
  )
  await expect(page.getByRole("alertdialog")).toContainText(
    "They can no longer read this project."
  )
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(clientsBox(page)).toContainText("No clients yet")
  await expect(inviteButton(page)).toBeFocused()

  // Removed client immediately gets Page not found on project and empty Shared with me.
  await clientPage.goto(`/shared/${project.id}`)
  await expect(
    clientPage.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()
  await clientPage.goto("/shared")
  await expect(clientPage.locator("main")).toContainText(
    "Nothing is shared with you now"
  )

  await clientCtx.close()
})

test("a new client signs up from the email link, confirms in the same or another browser, and never sees /welcome", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader } = await makeApprovedPhase()

  await putOnPlan(project.workspace.id, "studio_ai")

  const firstEmail = newEmail()
  const secondEmail = newEmail()

  await withDatabase(async (database) => {
    await inviteClient({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, name: "New Client One", email: firstEmail },
    })
    await inviteClient({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        name: "New Client Two",
        email: secondEmail,
      },
    })
  })

  // 1. Same browser: sign up from /sign-up, confirm -> lands on /invitations -> accept -> /shared/<id>.
  await page.goto("/sign-up")
  await page.getByLabel("Full name").fill("New Client One")
  await page.getByLabel("Email").fill(firstEmail)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })

  await page.goto(await confirmLink(firstEmail, undefined, "/"))
  await page.waitForURL(/\/invitations$/, { timeout: 30_000 })
  await page.getByRole("button", { name: /^Accept/ }).click()
  await page.waitForURL(new RegExp(`/shared/${project.id}$`), {
    timeout: 30_000,
  })

  // Opening /sign-up again while signed in never shows sign-up or /welcome.
  await page.goto("/sign-up")
  await page.waitForURL(/\/shared$/, { timeout: 30_000 })

  // 2. Another browser: sign up in browser 1, open confirm link in browser 2 -> Choose password -> /invitations.
  const ctxA = await browser.newContext()
  const pageA = await ctxA.newPage()

  await pageA.goto("/sign-up")
  await pageA.getByLabel("Full name").fill("New Client Two")
  await pageA.getByLabel("Email").fill(secondEmail)
  await pageA.getByLabel("Password").fill(PASSWORD)
  await pageA.getByRole("button", { name: "Create account" }).click()
  await expect(pageA).toHaveURL(/\/verify-email/, { timeout: 30_000 })

  const ctxB = await browser.newContext()
  const pageB = await ctxB.newPage()

  await pageB.goto(await confirmLink(secondEmail, undefined, "/"))
  await expect(
    pageB.getByRole("heading", { name: "Choose a password", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await pageB.getByLabel("Password").fill("other-browser-password")
  await pageB.getByRole("button", { name: "Confirm and sign in" }).click()
  await pageB.waitForURL(/\/invitations$/, { timeout: 30_000 })
  await pageB.getByRole("button", { name: /^Accept/ }).click()
  await pageB.waitForURL(new RegExp(`/shared/${project.id}$`), {
    timeout: 30_000,
  })

  await ctxA.close()
  await ctxB.close()
})

test("a new student or lecturer confirming still lands on Set up your account with their choice kept, and a lecturer client keeps Your projects", async ({
  page,
  browser,
}) => {
  test.slow()

  // 1. New lecturer confirming in the same browser keeps Lecturer selected.
  const lecturerSame = newEmail()

  await page.goto("/sign-up?as=lecturer")
  await page.getByLabel("Full name").fill("Dr. Same Browser")
  await page.getByLabel("Email").fill(lecturerSame)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/verify-email/, { timeout: 30_000 })

  await page.goto(await confirmLink(lecturerSame, undefined, "/?as=lecturer"))
  await expect(
    page.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    page.getByRole("radio", { name: /Lecturer/ })
  ).toBeChecked()
  expect((await accountOf(lecturerSame))?.emailVerified).toBe(true)

  // 2. New student confirming in another browser keeps Student selected.
  const studentOther = newEmail()
  const ctxA = await browser.newContext()
  const pageA = await ctxA.newPage()

  await pageA.goto("/sign-up?as=student")
  await pageA.getByLabel("Full name").fill("Student Other Browser")
  await pageA.getByLabel("Email").fill(studentOther)
  await pageA.getByLabel("Password").fill(PASSWORD)
  await pageA.getByRole("button", { name: "Create account" }).click()
  await expect(pageA).toHaveURL(/\/verify-email/, { timeout: 30_000 })

  const ctxB = await browser.newContext()
  const pageB = await ctxB.newPage()

  await pageB.goto(await confirmLink(studentOther, undefined, "/?as=student"))
  await expect(
    pageB.getByRole("heading", { name: "Choose a password", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await pageB.getByLabel("Password").fill("student-other-password")
  await pageB.getByRole("button", { name: "Confirm and sign in" }).click()
  await expect(
    pageB.getByRole("heading", { name: "Set up your account", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
  await expect(pageB.getByRole("radio", { name: /Student/ })).toBeChecked()

  await ctxA.close()
  await ctxB.close()

  // 3. A lecturer who is a client keeps Your projects AND also has Shared with me,
  // and gets "Page not found" on team pages of that project.
  const { project, leader } = await makeApprovedPhase()

  await putOnPlan(project.workspace.id, "studio_ai")

  const lecturerClient = await makePerson("Dr. Dual Role", {
    persona: "lecturer",
  })

  await withDatabase(async (database) => {
    await inviteClient({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        name: lecturerClient.name,
        email: lecturerClient.email,
      },
    })

    const [inv] = await database
      .select()
      .from(projectInvitations)
      .where(eq(projectInvitations.email, lecturerClient.email))

    await acceptInvitation({
      ctx: asPerson(database, lecturerClient),
      input: { invitationId: inv!.id },
    })

    // Also test closed project removal directly.
    await database
      .update(projects)
      .set({ status: "active" })
      .where(eq(projects.id, project.id))
  })

  const lecCtx = await browser.newContext()
  const lecPage = await lecCtx.newPage()

  await signIn(lecPage, lecturerClient.email, "Shared with me")
  await expect(
    lecPage.getByRole("link", { name: "Your projects" })
  ).toBeVisible()
  await expect(
    lecPage.getByRole("link", { name: "Shared with me" })
  ).toBeVisible()
  await expect(
    lecPage.getByRole("link", { name: "Set up a student or lecturer account" })
  ).toHaveCount(0)

  // Visiting team pages of that project says "Page not found".
  await lecPage.goto(project.path)
  await expect(
    lecPage.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()

  await lecCtx.close()
})
