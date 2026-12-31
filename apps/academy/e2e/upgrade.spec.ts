import {
  joinWorkspace,
  makePerson,
  makeProject,
  makeWorkspace,
  putOnPlan,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { practise } from "./support/practice"
import { expect, test, type Page } from "./support/test"

// The way to paying for a plan: Upgrade in the menu, and all three plans on the page Plan.

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

const upgrade = (page: Page) =>
  page.getByRole("link", { name: "Upgrade", exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const plans = (page: Page) =>
  page.getByRole("region", { name: "Plans", exact: true })

const names = (page: Page) => plans(page).getByRole("heading", { level: 3 })

const ALL = ["Academy Free", "Capstone Pro", "Studio AI"]

test("a student goes from Upgrade to paid with the keyboard", async ({
  page,
}) => {
  test.slow()

  const owner = await makePerson("Abla Mensah")
  const { path } = await makeWorkspace(owner.id, "Cassava Washer Team")
  const dialog = page.getByRole("dialog")

  await signIn(page, owner.email)
  await expect(page).toHaveURL(path)
  await sidebar(page).getByRole("link", { name: "Upgrade" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(`${path}/plan`)
  await expect(names(page)).toHaveText(ALL)
  // It is not on the page that it opens.
  await expect(upgrade(page)).toHaveCount(0)

  await button(page, "Buy Capstone Pro").focus()
  await page.keyboard.press("Enter")
  await dialog.getByRole("radio", { name: /16 weeks/ }).focus()
  await page.keyboard.press("Space")
  await dialog.getByRole("button", { name: "Continue" }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
  await button(page, "Pay all that is left, GHS 400").press("Enter")
  await practise(page, "Pay")

  await expect(
    page.getByRole("region", { name: "Plan", exact: true })
  ).toContainText("Capstone Pro", { timeout: 30_000 })
  await expect(button(page, "Add weeks")).toBeVisible()

  // Studio AI is still a better one.
  await page.goto(path)
  await expect(upgrade(page)).toBeVisible()
})

test("Upgrade is in a project's menu too, and not on the top plan", async ({
  page,
}) => {
  const leader = await makePerson("Kofi Owusu")
  const { path, workspace } = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(upgrade(page)).toHaveAttribute("href", `${workspace.path}/plan`)

  await putOnPlan(workspace.id, "studio_ai")
  await page.reload()
  await expect(sidebar(page).getByRole("link", { name: "Inbox" })).toBeVisible()
  await expect(upgrade(page)).toHaveCount(0)
})

test("a supervisor and a member who may not buy see no Upgrade, and still all three plans", async ({
  page,
}) => {
  const owner = await makePerson("Abla Mensah")
  const member = await makePerson("Yaw Tetteh")
  const lecturer = await makePerson("Efua Quaye", { persona: "lecturer" })
  const team = await makeWorkspace(owner.id, "Cassava Washer Team")
  const own = await makeWorkspace(lecturer.id, "Quaye Teams")

  await joinWorkspace(team.id, owner.id, member.id)

  for (const [{ email }, { path }] of [
    [member, team],
    [lecturer, own],
  ] as const) {
    await page.context().clearCookies()
    await signIn(page, email)
    await page.goto(path)
    await expect(
      sidebar(page).getByRole("link", { name: "Plan", exact: true })
    ).toBeVisible()
    await expect(upgrade(page)).toHaveCount(0)
    await page.goto(`${path}/plan`)
    await expect(names(page)).toHaveText(ALL)
  }
})

test("on a phone Upgrade is in Menu, and the plans fit in light and dark", async ({
  page,
}) => {
  const owner = await makePerson("Abla Mensah")
  const { path } = await makeWorkspace(owner.id, "Cassava Washer Team")

  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, owner.email)
  await expect(page).toHaveURL(path)
  await button(page, "Menu").click()
  await page.getByRole("dialog", { name: "Menu" }).getByText("Upgrade").click()
  await expect(page).toHaveURL(`${path}/plan`)
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden()

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expect(button(page, "Buy Studio AI")).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
