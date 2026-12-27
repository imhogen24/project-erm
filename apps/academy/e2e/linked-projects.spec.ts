import {
  makeApprovedLine,
  limitStudents,
  makeReadyProject,
  NEXT_YEAR,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PEELER = "Abrasive Drum Peeler (Food-Grade)"

const row = (page: Page, id: string) =>
  page.getByRole("row").filter({ hasText: id })

const start = (page: Page, id: string) =>
  row(page, id).getByRole("link", { name: `Start ${id}` })

const menu = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" })

// 15 April of next year.
async function pickDate(page: Page) {
  await page.getByLabel("Target Defense / Submission Date").click()

  const calendar = page.locator('[data-slot="calendar"]')

  await calendar.getByLabel("Choose the Year").selectOption(String(NEXT_YEAR))
  await calendar.getByLabel("Choose the Month").selectOption({ label: "Apr" })
  await calendar.getByRole("button", { name: /Apr[a-z]* 15[a-z]*,/ }).click()
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the leader starts a machine of a line, and everyone finds it, in ${colorScheme}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000)

    const { project, leader, analyst, supervisor } = await makeApprovedLine()

    const as = async (email: string) => {
      const context = await browser.newContext({ colorScheme })
      const page = await context.newPage()

      await signIn(page, email)

      return page
    }

    const page = await as(leader.email)

    await page.goto(project.path)
    await menu(page).getByRole("link", { name: "Linked projects" }).click()
    await expect(page.getByText("0 of 3 started")).toBeVisible()

    // With the keyboard alone.
    await start(page, "EQ-02").focus()
    await page.keyboard.press("Enter")
    await expect(page.getByLabel("Project Title")).toHaveValue(PEELER)
    await expect(page.getByLabel("Primary Problem Statement")).toHaveValue(
      /needs a custom machine: Abrasive Drum Peeler/
    )
    await expect(page.getByLabel("Semester Duration (Weeks)")).toHaveValue("")
    await expect(
      page.getByText("Physical machine, device, component, or prototype")
    ).toBeVisible()
    await expect(
      page.getByRole("radio", { name: /Physical machine/ })
    ).toHaveCount(0)
    await expect(
      page.getByRole("checkbox", { name: new RegExp(leader.name) })
    ).toBeDisabled()

    const tick = page.getByRole("checkbox", { name: new RegExp(analyst.name) })

    await tick.focus()
    await page.keyboard.press("Space")
    await expect(tick).not.toBeChecked()
    await page.keyboard.press("Space")
    await expect(tick).toBeChecked()

    const create = page.getByRole("button", { name: "Create project" })
    const noDate = page.getByText("Pick a date after today.")

    await page.getByLabel("Semester Duration (Weeks)").fill("16")
    await create.click()
    await expect(noDate).toBeVisible()

    await pickDate(page)
    await expect(noDate).toHaveCount(0)
    await create.click()

    await expect(
      page.getByRole("heading", { name: PEELER, level: 1 })
    ).toBeVisible()
    await expect(page.getByText("Has not accepted yet")).toBeVisible()

    // Its form keeps the route.
    await menu(page).getByRole("link", { name: "Project form" }).click()
    await expect(
      page.getByRole("button", { name: "Save changes" })
    ).toBeVisible()
    await expect(
      page.getByRole("radio", { name: /Physical machine/ })
    ).toHaveCount(0)
    // It gives no results, but its page says what it was started from.
    await expect(
      menu(page).getByRole("link", { name: "Linked projects" })
    ).toBeVisible()

    await page.goto(`${project.path}/linked`)
    await expect(page.getByText("1 of 3 started")).toBeVisible()
    await expect(row(page, "EQ-02")).toContainText("Started")
    await expect(
      row(page, "EQ-02").getByRole("link", { name: PEELER })
    ).toBeVisible()
    await expect(
      page.getByText(
        "Academy Free allows 1 active project, and 1 linked machine project beside each process project."
      )
    ).toBeVisible()
    await expect(
      row(page, "EQ-05").getByRole("button", { name: "Start EQ-05" })
    ).toBeDisabled()

    const student = await as(analyst.email)

    await expect(student.getByRole("link", { name: PEELER })).toBeVisible()
    await student.goto(`${project.path}/linked`)
    await expect(row(student, "EQ-05")).toContainText("Waiting")
    await expect(student.getByRole("link", { name: /^Start/ })).toHaveCount(0)
    await expect(student.getByRole("button", { name: /^Start/ })).toHaveCount(0)
    await student.goto(`${project.path}/linked/EQ-05`)
    await expect(student.getByText("Page not found")).toBeVisible()

    const lecturer = await as(supervisor.email)

    await lecturer.goto("/invitations")
    await expect(lecturer.getByText(PEELER)).toBeVisible()
    await lecturer.getByRole("button", { name: /^Accept/ }).click()
    await expect(
      lecturer.getByRole("heading", { name: PEELER, level: 1 })
    ).toBeVisible()
  })
}

test("on a phone each result is a card, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeApprovedLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/linked`)
  await expect(start(page, "EQ-07")).toBeVisible()
  await expect(page.getByRole("columnheader").first()).toBeHidden()
  expect(await sidewaysScroll(page)).toBe(0)
  await start(page, "EQ-07").click()
  await expect(
    page.getByRole("button", { name: "Create project" })
  ).toBeVisible()
  expect(await sidewaysScroll(page)).toBe(0)
})

test("too many students are refused at the tick boxes, until one is taken off", async ({
  page,
}) => {
  const { project, leader, analyst } = await makeApprovedLine()

  await limitStudents(project.workspace.id, 1)
  await signIn(page, leader.email)
  await page.goto(`${project.path}/linked/EQ-02`)
  await page.getByLabel("Semester Duration (Weeks)").fill("16")
  await pickDate(page)

  const create = page.getByRole("button", { name: "Create project" })
  const tooMany = page.getByText("This workspace allows 1 student in a team.")
  const tick = page.getByRole("checkbox", { name: new RegExp(analyst.name) })

  await create.click()
  await expect(tooMany).toBeVisible()
  await expect(tick).toHaveAttribute("aria-invalid", "true")
  await tick.click()
  await expect(tooMany).toHaveCount(0)
  await create.click()
  await expect(
    page.getByRole("heading", { name: PEELER, level: 1 })
  ).toBeVisible()
})

test("a product design project with no link has no such page", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/linked`)
  await expect(page.getByText("Page not found")).toBeVisible()
})
