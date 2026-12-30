import {
  makeCompletePhase,
  makePerson,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const box = (page: Page) =>
  page.getByRole("region", { name: "Co-supervisors", exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

const invite = (page: Page) =>
  page.getByRole("button", { name: "Invite co-supervisor" })

const send = (page: Page) =>
  dialog(page).getByRole("button", { name: "Send invitation" })

test("the leader invites a co-supervisor with the keyboard, who reads, comments and leaves", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, leader, analyst } = await makeCompletePhase()

  const co = await makePerson("Dr. Yaw Boadu", { persona: "lecturer" })

  await putOnPlan(project.workspace.id, "academy_free")

  await signIn(page, leader.email)
  await page.goto(`${project.path}/team`)
  await expect(
    page.getByRole("region", { name: "Observers", exact: true })
  ).toBeVisible()
  // Academy Free has one supervisor.
  await expect(box(page)).toHaveCount(0)

  await putOnPlan(project.workspace.id, "capstone_pro")
  await page.reload()
  await expect(box(page)).toContainText("No co-supervisors yet")

  await invite(page).press("Enter")
  await send(page).press("Enter")

  for (const label of ["Name", "Email", "Job title and company"]) {
    await expect(dialog(page).getByLabel(label)).toHaveAttribute(
      "aria-invalid",
      "true"
    )
  }

  await dialog(page).getByLabel("Name").fill(co.name)
  await dialog(page).getByLabel("Email").fill(analyst.email)
  await dialog(page).getByLabel("Job title and company").fill("Senior Lecturer")
  await expect(dialog(page).getByText("Enter their title.")).toHaveCount(0)
  await send(page).press("Enter")
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "This person cannot supervise. Their email, phone or account matches a student in Academy."
  )
  await dialog(page).getByLabel("Email").fill(co.email)
  await expect(dialog(page).getByRole("alert")).toHaveCount(0)
  await send(page).press("Enter")
  await expect(dialog(page)).toBeHidden()
  await expect(box(page)).toContainText("Pending")
  await expect(invite(page)).toBeFocused()

  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0)

  const theirs = await (await browser.newContext()).newPage()

  await signIn(theirs, co.email)
  await theirs.goto("/invitations")
  await expect(theirs.locator("main")).toContainText(/as a co-supervisor/i)
  await theirs.getByRole("button", { name: /^Accept/ }).click()
  // The invitation has the project's title too, so its address says it was opened.
  await theirs.waitForURL(new RegExp(`${project.path}$`), { timeout: 30_000 })
  await expect(
    theirs.getByRole("link", { name: /Phases to review/ })
  ).toHaveCount(0)

  await theirs.goto("/projects")
  await expect(
    theirs.getByRole("cell", { name: "Your roles Co-supervisor" })
  ).toBeVisible()

  // The screen is text, and a comment can be written.
  await theirs.goto(`${project.path}/tools/02A-P1.1`)
  await expect(
    theirs.getByRole("textbox", { name: "Problem Statement" })
  ).not.toBeEditable()
  await theirs
    .getByRole("region", { name: "Comments" })
    .getByRole("textbox")
    .first()
    .fill("Say who weighs the peel.")
  await theirs.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(theirs.getByRole("region", { name: "Comments" })).toContainText(
    "Co-supervisor"
  )

  await page.reload()
  await expect(box(page)).toContainText("Accepted")
  await page.getByRole("button", { name: `Remove ${co.name}` }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(box(page)).toContainText("No co-supervisors yet")
  await expect(invite(page)).toBeFocused()
})
