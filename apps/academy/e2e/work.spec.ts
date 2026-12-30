import {
  joinProject,
  makeCompletePhase,
  makePerson,
  makeProject,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { makeMinutes } from "./support/final-minutes"
import { watchChoice, whileStreamWaits } from "./support/slow"
import { expect, test, type Page } from "./support/test"

const choice = (page: Page, group: string, name: string) =>
  page.getByRole("radiogroup", { name: group }).getByRole("radio", { name })

const work = (page: Page, name: string) =>
  page
    .getByRole("table", { name: "Work", exact: true })
    .getByRole("row")
    .filter({ hasText: name })

const SIGN_OFF = "AG-1 Check, sign and submit"

test("a screen moves between to do and finished, chosen with the keyboard alone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(project.path)
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: "Work", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("main").getByText("1 to do, 8 finished")
  ).toBeVisible()
  await expect(work(page, SIGN_OFF)).toBeVisible()
  await expect(work(page, "Screen")).toHaveCount(0)

  await choice(page, "Show", "Finished").press("Enter")
  await expect(page).toHaveURL(/\/work\?show=finished$/)
  await expect(choice(page, "Show", "Finished")).toBeFocused()
  await expect(work(page, "Nothing missing")).toHaveCount(8)
  // Each has the ring it has on the page of its phase.
  await expect(
    work(page, "Nothing missing").locator('.look-list-lead [data-ring="open"]')
  ).toHaveCount(8)

  // Pressing the chosen one again keeps it.
  await page.keyboard.press("Enter")
  await expect(choice(page, "Show", "Finished")).toBeChecked()

  await work(page, "P1.1 Design Brief").getByRole("link").press("Enter")

  const objective = page.getByLabel(/^Primary Objective/).first()

  await objective.fill("")
  await expect(page.getByText("✓ Saved").first()).toBeVisible()
  await page.goto(`${project.path}/work`)
  await expect(work(page, "P1.1 Design Brief")).toContainText("1 answer")
  await expect(page.getByText("2 to do, 7 finished")).toBeVisible()
})

test("a picked choice holds while its list is still being read, and the next one adds to it", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/work`)
  await expect(work(page, SIGN_OFF)).toBeVisible()

  const show = await watchChoice(page, "Show")
  const whose = await watchChoice(page, "Whose")

  await whileStreamWaits(async () => {
    await choice(page, "Show", "All").click()
    // The page answers, and its list is not there yet.
    await expect(page).toHaveURL(/\/work\?show=all$/)
    await choice(page, "Whose", "Mine").click()
    await expect(page).toHaveURL(/\/work\?show=all&whose=mine$/)
    await expect(choice(page, "Show", "All")).toBeChecked()
    await expect(choice(page, "Whose", "Mine")).toBeChecked()
  })

  await expect(work(page, "P1.1 Design Brief")).toBeVisible()
  await expect(page).toHaveURL(/\/work\?show=all&whose=mine$/)
  expect(await show()).toEqual(["To do", "All"])
  expect(await whose()).toEqual(["Everyone", "Mine"])
})

test("a cycle is picked and kept, and the current one is marked", async ({
  page,
}) => {
  test.slow()

  const { project, supervisor } = await makeCompletePhase()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/work`)
  await choice(page, "View", "Cycles").click()
  await expect(page).toHaveURL(/\?view=cycles$/)

  const cycles = page.getByRole("table", { name: "Cycles", exact: true })
  const second = cycles.getByRole("link", { name: "Cycle 2", exact: true })

  await expect(cycles.getByText("Now", { exact: true })).toHaveCount(1)
  await second.press("Enter")
  await expect(page).toHaveURL(/\?view=cycles&cycle=2$/)
  await expect(second).toBeFocused()
  await page.reload()
  await expect(second).toHaveAttribute("aria-current", "true")
  await expect(page.getByRole("region", { name: /^Cycle 2, / })).toBeVisible()
  await expect(cycles.getByText("Now", { exact: true })).toHaveCount(1)
})

test("a task opens its minutes, and only who can have work picks Mine", async ({
  page,
}) => {
  test.slow()

  const { project, leader, analyst } = await makeCompletePhase()

  const observer = await makePerson("Prof. Akua Sarpong", {
    persona: "lecturer",
  })

  const minutesId = await makeMinutes(project.id, analyst, { isFinal: true })

  await joinProject(project.id, leader, observer, "observer")
  await signIn(page, analyst.email)
  await page.goto(`${project.path}/work?whose=mine`)
  await expect(work(page, "ACT-01")).toBeVisible()
  await work(page, "ACT-01").getByRole("link").click()
  await expect(page).toHaveURL(new RegExp(`\\?minutes=${minutesId}$`))
  await expect(page.getByRole("dialog")).toBeVisible()

  await page.context().clearCookies()
  await signIn(page, observer.email)
  await page.goto(`${project.path}/work?whose=mine`)
  await expect(work(page, SIGN_OFF)).toBeVisible()
  await expect(page.getByRole("radiogroup", { name: "Whose" })).toHaveCount(0)
})

test("a name with its roles takes two lines at most on a laptop, and Due stays in view", async ({
  page,
}) => {
  test.slow()

  const { project, leader, analyst } = await makeCompletePhase()

  await makeMinutes(project.id, analyst, { isFinal: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/work`)

  for (const name of [SIGN_OFF, "ACT-01"]) {
    const who = work(page, name).getByRole("cell").nth(3).locator("span").last()

    const lines = await who.evaluate((line) => {
      const range = document.createRange()

      range.selectNodeContents(line)

      return new Set([...range.getClientRects()].map(({ top }) => top)).size
    })

    expect(lines, name).toBeGreaterThan(0)
    expect(lines, name).toBeLessThanOrEqual(2)
  }

  // The wider column does not push the date out of view.
  await expect(
    work(page, SIGN_OFF).getByRole("cell").filter({ hasText: "Due" })
  ).toBeInViewport({ ratio: 1 })
})

test("at 1280px with only tasks, the Work column stays wide enough that ordinary words stay whole", async ({
  page,
}) => {
  test.slow()

  const { project, analyst } = await makeCompletePhase()

  await makeMinutes(project.id, analyst, { isFinal: true })
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page, analyst.email)
  await page.goto(`${project.path}/work?whose=mine`)

  const cell = work(page, "ACT-01").getByRole("cell").first()

  await expect(cell).toBeVisible()

  const box = await cell.boundingBox()

  expect(box!.width).toBeGreaterThanOrEqual(220)

  // The name of the phase has one line and its state the next, so a row stays low.
  const phase = work(page, "ACT-01").getByRole("cell").filter({ hasText: "P1" })

  expect((await phase.first().boundingBox())!.height).toBeLessThan(45)
  await expect(
    work(page, "ACT-01").getByRole("cell").filter({ hasText: "Due" })
  ).toBeInViewport({ ratio: 1 })
})

test("without an agreed calendar the cycles lead to it, and a stranger finds no page", async ({
  page,
}) => {
  const leader = await makePerson("Esi Mansah")
  const stranger = await makePerson("Kojo Antwi")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/work`)
  await expect(page.getByText("Nothing to do now")).toBeVisible()
  await choice(page, "View", "Cycles").click()
  await expect(page.getByText("The calendar is not agreed yet")).toBeVisible()
  await page.getByRole("link", { name: "Open calendar" }).click()
  await expect(page).toHaveURL(`${project.path}/calendar`)

  await page.context().clearCookies()
  await signIn(page, stranger.email)
  await page.goto(`${project.path}/work`)
  await expect(page.getByText("Page not found")).toBeVisible()
})

test("on a phone nothing scrolls sideways, and a picked cycle comes into view", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const query of ["?show=all", "?view=cycles"]) {
      await page.goto(`${project.path}/work${query}`)
      await expect(
        page.getByRole("main").getByText("1 to do, 8 finished")
      ).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  await page.getByRole("link", { name: "Cycle 2", exact: true }).click()
  await expect(
    page.getByRole("heading", { name: /^Cycle 2, / })
  ).toBeInViewport()
})
