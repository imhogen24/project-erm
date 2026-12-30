import { and, eq } from "drizzle-orm"

import { workspaceMembers } from "@/db/schema"

import {
  confirmLink,
  joinProject,
  joinWorkspace,
  makePerson,
  makeReadyProject,
  newEmail,
  NEXT_YEAR,
  PASSWORD,
  putOnPlan,
  signIn,
  withDatabase,
} from "./support/data"
import { frame, linkTo } from "./support/frame"
import { practise } from "./support/practice"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"

// What people come for on the screens around the work, each from its start to done.

const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const box = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true })

const minutes = (page: Page) =>
  page.getByRole("dialog", { name: "Meeting minutes" })

const cell = (page: Page, column: string) =>
  minutes(page).getByLabel(`${column}, row 1`, { exact: true })

// In the frame around the page, or behind Menu on a phone.
async function inMenu(page: Page, role: "button" | "link", name: string) {
  const menu = page.getByRole("button", { name: "Menu", exact: true })
  const isPhone = await menu.isVisible()

  if (isPhone) {
    await menu.click()
  }

  if (isPhone || role === "button") {
    await (isPhone ? page.getByRole("dialog") : frame(page))
      .getByRole(role, { name, exact: true })
      .click()
  } else {
    await (await linkTo(page, name)).click()
  }
}

const openProject = (page: Page, project: { title: string }) =>
  page
    .getByRole("table", { name: "Your projects" })
    .getByRole("link", { name: new RegExp(project.title) })
    .click()

async function pick(page: Page, column: string, option: string | RegExp) {
  await cell(page, column).click()
  await page.getByRole("option", { name: option }).click()
}

async function pickDay(page: Page, field: ReturnType<Page["locator"]>) {
  await field.click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByRole("combobox").last().selectOption(String(NEXT_YEAR))
  await calendar.getByRole("combobox").first().selectOption({ label: "Mar" })
  await calendar.getByRole("button", { name: /March 16th/ }).click()
  await expect(field).toContainText(`16 Mar ${NEXT_YEAR}`)
  // While it fades out it is a dialog too, beside the one it was opened from.
  await expect(calendar).toBeHidden()
}

for (const viewport of sizes) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test("a new student gets from the landing page to their workspace", async ({
      page,
    }) => {
      test.slow()

      const email = newEmail()

      await page.goto("/")
      await page.getByRole("link", { name: "Start Project" }).first().click()
      await expect(heading(page, "Create your account")).toBeVisible({
        timeout: 30_000,
      })
      // The app is a page load of its own, which drops what is typed before it is ready.
      await page.locator("html[data-hydrated]").waitFor()
      await page.getByLabel("Full name").fill("Efua Quaye")
      await page.getByLabel("Email").fill(email)
      await page.getByLabel("Password").fill(PASSWORD)
      await page.getByRole("button", { name: "Create account" }).click()
      await expect(heading(page, "Check your email")).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.getByText(email)).toBeVisible()

      // The link in the email.
      await page.goto(await confirmLink(email))
      await expect(heading(page, "Set up your account")).toBeVisible({
        timeout: 30_000,
      })
      await page.getByLabel("Phone / WhatsApp").fill("+233 24 123 4567")
      await page
        .getByRole("combobox", { name: "University / Organization" })
        .click()
      await page.getByRole("option", { name: /^KNUST/ }).click()
      await page
        .getByRole("combobox", { name: "Engineering Department" })
        .click()
      await page.getByRole("option", { name: "Mechanical" }).click()
      await page.getByLabel("Workspace Name").fill("Washer Team 2026")
      await page.getByRole("button", { name: "Create workspace" }).click()
      await expect(heading(page, "Your projects")).toBeVisible({
        timeout: 30_000,
      })
      await expect(page).toHaveURL(/\/w\//)
      await expect(
        page.getByRole("link", { name: "Start new project" })
      ).toBeVisible()
    })

    test("a student writes minutes, finalizes them and finds their own open task", async ({
      page,
    }) => {
      test.slow()

      const { project, leader } = await makeReadyProject()

      await signIn(page, leader.email)
      await openProject(page, project)
      await expect(
        page.getByRole("region", { name: "What is next" })
      ).toBeVisible({ timeout: 30_000 })
      await inMenu(page, "button", "Minutes")
      await minutes(page).getByRole("button", { name: "New minutes" }).click()

      const choice = page.getByRole("dialog", { name: "New minutes" })

      await choice.getByRole("radio", { name: "Blank page" }).click()
      await choice.getByRole("button", { name: "Create" }).click()
      await expect(minutes(page).getByLabel("Title")).toHaveValue("Blank page")
      await minutes(page).getByLabel("Title").fill("Drum talk")

      for (const [name, time] of [
        ["Start", "11:00"],
        ["End", "11:30"],
      ] as const) {
        await minutes(page).getByLabel(name).first().fill(time)
      }

      for (const person of await minutes(page)
        .getByRole("combobox", { name: /^Attendance ?, row / })
        .all()) {
        await person.click()
        await page.getByRole("option", { name: "Present" }).click()
      }

      await cell(page, "Working Topic").fill("Drum speed")
      await cell(page, "Discussion Notes").fill("41 kg/hr is enough.")
      await minutes(page)
        .getByRole("region", { name: "Tasks", exact: true })
        .getByRole("button", { name: "Add row" })
        .click()
      await cell(page, "Action Description").fill("Order the drum shaft")
      await pick(page, "Assignee", new RegExp(leader.name))
      await pickDay(page, cell(page, "Due Date"))
      await pick(page, "Priority", "High")
      await expect(minutes(page).getByText("✓ Saved")).toBeVisible()

      await minutes(page).getByRole("button", { name: "Finalize" }).click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Finalize" })
        .click()
      await expect(
        minutes(page).getByRole("region", { name: "Signed off" })
      ).toBeVisible()

      // The way back stays in view, wherever the minutes are scrolled to.
      const back = minutes(page).getByRole("button", { name: "All minutes" })

      await expect(back).toBeInViewport({ ratio: 1 })
      await back.click()
      await minutes(page).getByRole("radio", { name: "Tasks" }).click()
      await minutes(page).getByRole("radio", { name: "Mine" }).click()

      const task = minutes(page)
        .getByRole("row")
        .filter({ hasText: "Order the drum shaft" })

      await expect(task).toContainText(`16 Mar ${NEXT_YEAR}`)
      await expect(task.getByRole("combobox")).toHaveText("Open")
    })

    test("a student sees what is left of the closing fee, and one tap leads to the payment page", async ({
      page,
    }) => {
      test.slow()

      const { project, leader } = await makeThesis()
      const member = await makePerson("Maame Asiedu")

      await joinProject(project.id, leader, member, "student")
      await signIn(page, leader.email)
      await openProject(page, project)
      await expect(
        page.getByRole("region", { name: "What is next" })
      ).toBeVisible({ timeout: 30_000 })
      await inMenu(page, "link", "Closing fee")
      await expect(heading(page, "Closing fee")).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.getByText("Left to pay")).toBeInViewport()
      await expect(page.getByText("GHS 200").first()).toBeInViewport()
      await button(page, "Start payment").click()
      await page.getByRole("radio", { name: "One person pays it all" }).click()
      await page.getByRole("button", { name: "Continue" }).click()

      const pay = button(page, "Pay all that is left, GHS 200")

      await expect(pay).toBeInViewport({ ratio: 1 })
      await pay.click()
      await practise(page, "Pay")
      await expect(heading(page, "Closing fee")).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.locator("#closing-fee-state")).toHaveText("Paid")
    })

    test("a leader plans a meeting and confirms it", async ({ page }) => {
      test.slow()

      const { project, leader } = await makeReadyProject()

      await putOnPlan(project.workspace.id, "capstone_pro")
      await signIn(page, leader.email)
      await openProject(page, project)
      await expect(
        page.getByRole("region", { name: "What is next" })
      ).toBeVisible({ timeout: 30_000 })
      await inMenu(page, "link", "Meetings")
      await button(page, "Plan a meeting").click()

      const asks = page.getByRole("dialog")
      const field = (name: string) => asks.getByLabel(name, { exact: true })

      await field("Title").fill("Drum bearing check")
      await pickDay(page, field("Date"))
      await field("Start").fill("10:00")
      await field("End").fill("11:00")
      await field("Link").fill("https://meet.example/drum")
      await asks.getByRole("button", { name: "Save" }).click()
      await expect(asks).toBeHidden()

      const row = box(page, "Upcoming")
        .getByRole("row")
        .filter({ hasText: "Drum bearing check" })

      await expect(row).toContainText("Planned")
      await row.getByRole("link").click()
      await expect(heading(page, "Drum bearing check")).toBeVisible({
        timeout: 30_000,
      })
      await button(page, "Confirm meeting").click()
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Confirm meeting" })
        .click()
      await expect(
        page.getByRole("main").getByText("Confirmed", { exact: true })
      ).toBeVisible({ timeout: 30_000 })
    })
  })
}

test("the owner and the leader of an active project each start, change and cancel a purchase, and another member only pays", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeReadyProject()
  const owner = await makePerson("Abla Mensah")
  const member = await makePerson("Yaw Tetteh")
  const { id, path } = project.workspace

  for (const person of [owner, member]) {
    await joinWorkspace(id, leader.id, person.id)
  }

  // The leader of the project is a plain member of the workspace.
  await withDatabase(async (database) => {
    for (const [person, role] of [
      [leader, "member"],
      [owner, "owner"],
    ] as const) {
      await database
        .update(workspaceMembers)
        .set({ role })
        .where(
          and(
            eq(workspaceMembers.workspaceId, id),
            eq(workspaceMembers.personId, person.id)
          )
        )
    }
  })

  const asks = page.getByRole("dialog")

  const open = async (person: { email: string }) => {
    await page.context().clearCookies()
    await signIn(page, person.email)
    await page.goto(`${path}/plan`)
  }

  const start = async () => {
    await button(page, "Buy Capstone Pro").click()
    await asks.getByRole("radio", { name: /16 weeks/ }).click()
    await asks.getByRole("radio", { name: /One person pays/ }).click()
    await asks.getByRole("button", { name: "Continue" }).click()
    await expect(asks).toBeHidden()
    await expect(box(page, "Purchase")).toContainText("Capstone Pro, 16 weeks")
  }

  for (const person of [owner, leader]) {
    await open(person)
    await start()
    await button(page, "Change").click()
    await asks.getByRole("radio", { name: /32 weeks/ }).click()
    await asks.getByRole("button", { name: "Continue" }).click()
    await expect(asks).toBeHidden()
    await expect(box(page, "Purchase")).toContainText("Capstone Pro, 32 weeks")
    await button(page, "Cancel purchase").click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel purchase" })
      .click()
    await expect(box(page, "Purchase")).toHaveCount(0)
  }

  await open(member)
  await expect(box(page, "Plan")).toContainText("Academy Free")
  await expect(button(page, "Buy Capstone Pro")).toHaveCount(0)

  await open(owner)
  await start()
  await open(member)
  await expect(button(page, "Change")).toHaveCount(0)
  await expect(button(page, "Cancel purchase")).toHaveCount(0)
  await button(page, "Pay all that is left, GHS 400").click()
  await expect(heading(page, "Practice payment")).toBeVisible({
    timeout: 30_000,
  })
})
