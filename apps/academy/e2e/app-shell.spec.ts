import { randomUUID } from "node:crypto"

import {
  joinWorkspace,
  makePerson,
  makeWorkspace,
  putOnPlan,
  setUpOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

// The sidebar shows from 1280 pixels, the phone's top bar below it. Both are in
// the page, one hidden.
const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const menu = (page: Page) => page.getByRole("dialog", { name: "Menu" })

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

// Someone in two workspaces: their own, joined first, then another's.
async function inTwo() {
  const person = await makePerson("Esi Mansah")
  const other = await makePerson("Kwaku Boateng")
  const second = await makeWorkspace(other.id, "KNUST MechEng Capstone 2026")
  const first = await makeWorkspace(person.id, "Cassava Processing Group 2026")

  await joinWorkspace(second.id, other.id, person.id)

  return { person, first, second }
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test("signing in opens the person's workspace", async ({ page }) => {
      const person = await makePerson()
      const workspace = await makeWorkspace(person.id, "Solar Dryer Team")

      await signIn(page, person.email)

      await expect(page).toHaveURL(workspace.path)
      await expect(heading(page, "Your projects")).toBeVisible()
      await expect(page.getByText("0 projects")).toBeVisible()
      await expect(
        page.getByRole("link", { name: "Start new project" })
      ).toHaveAttribute("href", `${workspace.path}/projects/new`)
      await expect(
        sidebar(page).getByRole("link", { name: "Free Solar Dryer Team" })
      ).toHaveAttribute("href", workspace.path)
      await expect(
        sidebar(page).getByRole("link", { name: "Your projects" })
      ).toHaveAttribute("aria-current", "page")
      await expect(page.getByText("Workspaces")).toHaveCount(0)
      await expect(sidebar(page).getByText(person.email)).toBeVisible()
      await expect(page.locator("html")).toHaveClass(
        new RegExp(`(^| )${colorScheme}( |$)`)
      )
    })
  })
}

test("someone in no workspace starts on /projects with no card, and makes one there", async ({
  page,
}) => {
  const person = await makePerson()

  await signIn(page, person.email)

  await expect(page).toHaveURL("/projects")
  await expect(
    sidebar(page).getByRole("navigation").getByRole("link")
  ).toHaveText(["Your projects", "Feedback"])

  const create = page.getByRole("button", { name: "Create workspace" })

  await create.click()
  await expect(page.getByText("Name your workspace.")).toBeVisible()

  await page.getByLabel("Workspace Name").fill("Solar Dryer Team")
  await create.dblclick()
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 })
  await expect(
    sidebar(page).getByRole("link", { name: "Free Solar Dryer Team" })
  ).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Start new project" })
  ).toBeVisible()
  expect((await setUpOf(person.id)).workspaces).toMatchObject([
    { name: "Solar Dryer Team" },
  ])
})

test("the card names the plan in force", async ({ page }) => {
  const person = await makePerson()
  const workspace = await makeWorkspace(person.id, "Solar Dryer Team")

  await putOnPlan(workspace.id, "studio_ai")
  await signIn(page, person.email)
  await expect(
    sidebar(page).getByRole("link", { name: "AI Solar Dryer Team" })
  ).toBeVisible()

  await putOnPlan(workspace.id, "capstone_pro", "2020-01-01")
  await page.reload()
  await expect(
    sidebar(page).getByRole("link", { name: "Free Solar Dryer Team" })
  ).toBeVisible()
})

test("/ opens the workspace joined first, and the sidebar switches to the other", async ({
  page,
}) => {
  const { person, first, second } = await inTwo()

  await signIn(page, person.email)
  await expect(page).toHaveURL(first.path)

  const link = (name: string) =>
    sidebar(page).getByRole("link", { name, exact: true })

  await expect(sidebar(page).getByText("Workspaces")).toBeVisible()
  await expect(link(first.name)).toHaveAttribute("aria-current", "page")
  await expect(link(second.name)).not.toHaveAttribute("aria-current")

  // In the order they joined, after the card and Your projects.
  await expect(
    sidebar(page).getByRole("navigation").getByRole("link")
  ).toHaveText([
    `Free${first.name}`,
    "Your projects",
    "Feedback",
    "Plan",
    first.name,
    second.name,
    "Upgrade",
  ])

  await link(second.name).click()
  await expect(page).toHaveURL(second.path)
  await expect(link(second.name)).toHaveAttribute("aria-current", "page")
  await expect(link(first.name)).not.toHaveAttribute("aria-current")
})

test("on a phone one menu has the same links and switches workspace", async ({
  page,
}) => {
  const { person, first, second } = await inTwo()

  await page.setViewportSize(PHONE)
  await signIn(page, person.email)
  await expect(page).toHaveURL(first.path)
  await expect(sidebar(page)).toBeHidden()
  await page.getByRole("button", { name: "Menu" }).click()

  await expect(menu(page).getByRole("link")).toHaveText([
    `Free${first.name}`,
    "Your projects",
    "Feedback",
    "Plan",
    first.name,
    second.name,
    "Upgrade",
  ])
  await menu(page).getByRole("link", { name: second.name }).click()

  await expect(page).toHaveURL(second.path)
  await expect(menu(page)).toBeHidden()
})

test("a workspace the person is not in looks like an address that does not exist", async ({
  page,
}) => {
  const owner = await makePerson("Esi Mansah")
  const theirs = await makeWorkspace(owner.id, "Not Yours")
  const person = await makePerson()

  await signIn(page, person.email)

  const seen: (string | number | undefined)[][] = []

  for (const path of [
    "/nothing",
    theirs.path,
    `/w/${randomUUID()}`,
    "/w/not-an-id",
  ]) {
    const response = await page.goto(path)

    await expect(heading(page, "Page not found")).toBeVisible()
    seen.push([response?.status(), await page.locator("main").innerText()])
    expect(await page.content()).not.toContain(theirs.name)
  }

  expect(seen[0]![0]).toBe(404)
  expect(new Set(seen.map((each) => JSON.stringify(each))).size).toBe(1)

  await page.getByRole("link", { name: "Go to the start page" }).click()
  await expect(page).toHaveURL("/projects")
})

test("a closed sidebar stays closed after a reload, and opens again", async ({
  page,
}) => {
  const person = await makePerson()

  await makeWorkspace(person.id, "Solar Dryer Team")
  await signIn(page, person.email)
  await page.getByRole("button", { name: "Close sidebar" }).click()
  await expect(sidebar(page)).toBeHidden()

  await page.reload()
  await expect(heading(page, "Your projects")).toBeVisible()
  await expect(sidebar(page)).toBeHidden()

  await page.getByRole("button", { name: "Open sidebar" }).click()
  await expect(sidebar(page)).toBeVisible()
})

test("signing out goes to Sign in, and the workspace then asks for it", async ({
  page,
}) => {
  const person = await makePerson()
  const workspace = await makeWorkspace(person.id, "Solar Dryer Team")

  await signIn(page, person.email)
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/sign-in$/, { timeout: 30_000 })

  await page.goto(workspace.path)
  await expect(page).toHaveURL(/\/sign-in$/)
})

test("a long workspace name stays on one line, and nothing scrolls sideways", async ({
  page,
}) => {
  const person = await makePerson()
  const short = await makeWorkspace(person.id, "Short")
  const long = await makeWorkspace(person.id, "Long name ".repeat(8).trim())

  await signIn(page, person.email)

  const height = async (name: string) =>
    (await sidebar(page)
      .getByRole("link", { name: `Free ${name}` })
      .boundingBox())!.height

  const oneLine = await height(short.name)

  await page.goto(long.path)
  expect(await height(long.name)).toBe(oneLine)
  expect(await sidewaysScroll(page)).toBe(0)

  await page.setViewportSize(PHONE)
  expect(await sidewaysScroll(page)).toBe(0)
  await page.getByRole("button", { name: "Menu" }).click()
  await expect(menu(page)).toBeVisible()

  const box = (await menu(page).boundingBox())!

  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width)
  expect(
    await menu(page).evaluate((each) => each.scrollWidth - each.clientWidth)
  ).toBe(0)
})
