import { eq } from "drizzle-orm"

import { projects, workspaces } from "@/db/schema"
import { dayOf, plus } from "@/lib/project-calendar"
import {
  OVERVIEW_LATE_PROJECT,
  OVERVIEW_WORKSPACE,
} from "@/scripts/db/samples/rdp-469"
import { closeProject } from "@/server/projects/close-project"

import {
  asPerson,
  fillSignIn,
  makePerson,
  makeProject,
  makeWorkspace,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const SEED_PASSWORD = "password"

const PHONE = { width: 375, height: 812 }

async function signInSeeded(page: Page, email: string) {
  await page.context().clearCookies()
  await page.goto("/sign-in")
  await fillSignIn(page, email, SEED_PASSWORD)
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 30_000 })
}

async function seededIds() {
  return withDatabase(async (database) => {
    const [workspace] = await database
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.name, OVERVIEW_WORKSPACE))

    const [lateProject] = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, OVERVIEW_LATE_PROJECT))

    return { workspaceId: workspace!.id, lateProjectId: lateProject!.id }
  })
}

async function pickShow(page: Page, label: string) {
  const trigger = page.getByRole("combobox", { name: "Show" })

  await trigger.focus()
  await page.keyboard.press("Enter")
  await page.getByRole("option", { name: label, exact: true }).click()
}

test("owner navigates from menu, filters, searches, reloads, opens own project, and uses Ctrl+K", async ({
  page,
}) => {
  test.slow()

  const { workspaceId, lateProjectId } = await seededIds()

  await signInSeeded(page, "overview.owner@university.example")
  await page.goto(`/w/${workspaceId}`)

  // Team overview appears in the Work group before Plan.
  const nav = page.locator("aside")
  const navLinks = await nav.getByRole("link").allTextContents()

  const overviewIndex = navLinks.indexOf("Team overview")
  const planIndex = navLinks.indexOf("Plan")

  expect(overviewIndex).toBeGreaterThan(-1)
  expect(planIndex).toBeGreaterThan(overviewIndex)

  await nav.getByRole("link", { name: "Team overview", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}/teams$`))
  await expect(
    page.getByRole("heading", { name: "Team overview", level: 1 })
  ).toBeVisible()
  await expect(
    page.getByText("3 teams, 1 late, 2 waiting for approval", { exact: true })
  ).toBeVisible()

  const table = page.getByRole("table", { name: "Teams" })
  const dataRows = table.getByRole("row").filter({ has: page.getByRole("cell") })

  await expect(dataRows).toHaveCount(3)
  await expect(dataRows.nth(0)).toContainText(
    "Cassava Grater with Safety Interlock"
  )
  await expect(dataRows.nth(0)).toContainText("P1 Open")
  await expect(dataRows.nth(0)).toContainText("(late)")
  await expect(
    dataRows.nth(0).getByRole("link", {
      name: "Cassava Grater with Safety Interlock",
    })
  ).toHaveCount(0)

  await expect(dataRows.nth(1)).toContainText("Palm Kernel Cracker")
  await expect(dataRows.nth(1)).toContainText("P1 In review")
  await expect(dataRows.nth(1)).toContainText("P1 Brief and specifications")
  await expect(dataRows.nth(1)).toContainText("3 working days, supervisor")
  await expect(
    dataRows.nth(1).getByRole("link", { name: "Palm Kernel Cracker" })
  ).toBeVisible()

  await expect(dataRows.nth(2)).toContainText("Pedal Maize Sheller")
  await expect(dataRows.nth(2)).toContainText("Setting up")
  await expect(dataRows.nth(2)).toContainText("Calendar")
  await expect(dataRows.nth(2)).toContainText("1 working day, supervisor")
  await expect(
    dataRows.nth(2).getByRole("link", { name: "Pedal Maize Sheller" })
  ).toHaveCount(0)

  // Filter: Late.
  await pickShow(page, "Late")
  await expect(page).toHaveURL(/show=late/)
  await expect(dataRows).toHaveCount(1)
  await expect(dataRows.nth(0)).toContainText(
    "Cassava Grater with Safety Interlock"
  )
  await expect(
    page.getByText("3 teams, 1 late, 2 waiting for approval", { exact: true })
  ).toBeVisible()

  // Filter: Waiting for approval.
  await pickShow(page, "Waiting for approval")
  await expect(page).toHaveURL(/show=waiting/)
  await expect(dataRows).toHaveCount(2)
  await expect(dataRows.nth(0)).toContainText("Palm Kernel Cracker")
  await expect(dataRows.nth(1)).toContainText("Pedal Maize Sheller")

  // Filter: Finished and closed.
  await pickShow(page, "Finished and closed")
  await expect(page).toHaveURL(/show=ended/)
  await expect(dataRows).toHaveCount(1)
  await expect(dataRows.nth(0)).toContainText("Groundnut Roaster")
  await expect(dataRows.nth(0)).toContainText("Closed")

  // Reload keeps choice.
  await page.reload()
  await expect(page).toHaveURL(/show=ended/)
  await expect(dataRows).toHaveCount(1)
  await expect(dataRows.nth(0)).toContainText("Groundnut Roaster")

  // Back to Under way, then search "kojo" and reload.
  await pickShow(page, "Under way")
  await expect(dataRows).toHaveCount(3)

  const searchBox = page.getByRole("searchbox", { name: "Search teams" })

  await searchBox.fill("kojo")
  await expect(page).toHaveURL(/\?q=kojo$/)
  await expect(dataRows).toHaveCount(1)
  await expect(dataRows.nth(0)).toContainText("Pedal Maize Sheller")

  await page.reload()
  await expect(searchBox).toHaveValue("kojo")
  await expect(dataRows).toHaveCount(1)

  // Empty search result and Clear search with focus restoration.
  await searchBox.fill("zzz")
  await expect(page.getByText("No team matches", { exact: true })).toBeVisible()

  const clear = page.getByRole("button", { name: "Clear search" })

  await clear.focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}/teams$`))
  await expect(searchBox).toBeFocused()
  await expect(searchBox).toHaveValue("")
  await expect(dataRows).toHaveCount(3)

  // Command menu (Ctrl+K) finds Team overview and opens it from Your projects.
  await page.goto(`/w/${workspaceId}`)
  await page.keyboard.press("Control+k")

  const commandDialog = page.getByRole("dialog", { name: "Search" })

  await expect(commandDialog).toBeVisible()
  await commandDialog.getByRole("combobox").fill("team overview")
  await commandDialog
    .getByRole("option", { name: "Team overview", exact: true })
    .click()
  await expect(page).toHaveURL(new RegExp(`/w/${workspaceId}/teams$`))

  // Owner can open their own project from the table.
  await page.getByRole("link", { name: "Palm Kernel Cracker" }).click()
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+$/)
  await expect(
    page.getByRole("heading", { name: "Palm Kernel Cracker", level: 1 })
  ).toBeVisible()

  // Owner still gets "Page not found" on a project they hold no role on.
  await page.goto(`/projects/${lateProjectId}`)
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()
})

test("non-owners, supervisors and strangers get Page not found and no menu link", async ({
  page,
}) => {
  const { workspaceId } = await seededIds()

  // Non-owner workspace member.
  await signInSeeded(page, "overview.late@university.example")
  await page.goto(`/w/${workspaceId}`)
  await expect(
    page.getByRole("link", { name: "Team overview", exact: true })
  ).toHaveCount(0)

  await page.goto(`/w/${workspaceId}/teams`)
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()

  // Supervisor.
  await signInSeeded(page, "supervisor.cl3@university.example")
  await page.goto(`/w/${workspaceId}/teams`)
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()

  // Stranger.
  const stranger = await makePerson("Stranger User")

  await page.context().clearCookies()
  await signIn(page, stranger.email)
  await page.goto(`/w/${workspaceId}/teams`)
  await expect(
    page.getByRole("heading", { name: "Page not found", level: 1 })
  ).toBeVisible()
})

test("Free, Capstone Pro and expired Studio AI show the plan refusal with See plans; empty states work", async ({
  page,
}) => {
  const owner = await makePerson("Owner Plan Check")
  const workspace = await makeWorkspace(owner.id, "Plan Check Studio")

  await signIn(page, owner.email)

  // Academy Free: no link, address shows refusal with See plans.
  await page.goto(workspace.path)
  await expect(
    page.getByRole("link", { name: "Team overview", exact: true })
  ).toHaveCount(0)

  await page.goto(`${workspace.path}/teams`)
  await expect(
    page.getByRole("heading", { name: "Team overview", level: 1 })
  ).toBeVisible()
  await expect(
    page.getByText("Academy Free does not include the team overview.", {
      exact: true,
    })
  ).toBeVisible()
  await expect(page.getByRole("searchbox")).toHaveCount(0)
  await expect(page.getByRole("table")).toHaveCount(0)

  await page.getByRole("link", { name: "See plans" }).click()
  await expect(page).toHaveURL(new RegExp(`${workspace.path}/plan$`))

  // Capstone Pro: refused too.
  await putOnPlan(workspace.id, "capstone_pro", null)
  await page.goto(`${workspace.path}/teams`)
  await expect(
    page.getByText("Capstone Pro does not include the team overview.", {
      exact: true,
    })
  ).toBeVisible()

  // Studio AI after its last day: refused as Academy Free.
  await putOnPlan(workspace.id, "studio_ai", plus(dayOf(new Date()), -1))
  await page.goto(`${workspace.path}/teams`)
  await expect(
    page.getByText("Academy Free does not include the team overview.", {
      exact: true,
    })
  ).toBeVisible()

  // Active Studio AI with no projects: "No teams yet".
  await putOnPlan(workspace.id, "studio_ai", null)
  await page.goto(`${workspace.path}/teams`)
  await expect(page.getByText("0 teams", { exact: true })).toBeVisible()
  await expect(page.getByText("No teams yet", { exact: true })).toBeVisible()

  // Only a closed project: "No team is under way".
  const closed = await makeProject(owner, {
    title: "Closed Only Machine",
  })

  await putOnPlan(closed.workspace.id, "studio_ai", null)
  await withDatabase((database) =>
    closeProject({
      ctx: asPerson(database, owner),
      input: { projectId: closed.id, reason: "Ended early." },
    })
  )
  await page.goto(`${closed.workspace.path}/teams`)
  await expect(
    page.getByText("No team is under way", { exact: true })
  ).toBeVisible()

  await pickShow(page, "Finished and closed")
  await expect(
    page
      .getByRole("table", { name: "Teams" })
      .getByText("Closed Only Machine", { exact: true })
  ).toBeVisible()
})

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("renders cleanly at desktop and 375px phone width with no sideways scroll", async ({
      page,
    }) => {
      const { workspaceId } = await seededIds()

      await signInSeeded(page, "overview.owner@university.example")
      await page.goto(`/w/${workspaceId}/teams`)
      await expect(
        page.getByRole("heading", { name: "Team overview", level: 1 })
      ).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)

      await page.setViewportSize(PHONE)
      await expect(
        page.getByText("Cassava Grater with Safety Interlock")
      ).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)

      // Phone menu includes Team overview.
      await page.getByRole("button", { name: "Menu" }).click()
      const menu = page.getByRole("dialog", { name: "Menu" })

      await expect(
        menu.getByRole("link", { name: "Team overview", exact: true })
      ).toBeVisible()
    })
  })
}

test("public website plan table shows Team overview as Yes without Coming soon", async ({
  page,
}) => {
  // The comparison of plans stands on its own public page; the landing page
  // holds no table.
  await page.goto("/plans")

  const plansTable = page.getByRole("table", { name: "Plans" })
  const row = plansTable.getByRole("row", { name: /^Team overview/ })

  await expect(row).toBeVisible()
  await expect(row).not.toContainText("Coming soon")
  await expect(row).toContainText("Yes")
})
