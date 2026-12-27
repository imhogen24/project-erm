import { recordOf, sidewaysScroll, signIn } from "./support/data"
import { expect, test, type Page } from "./support/test"
import { makeResearchThesis } from "./support/thesis"
import { makeThesisWithWork } from "./support/thesis-work"

const PUGH = "P4.3 Believe & Pugh: Weighted Pugh matrix"

const PICK_ONE = "Pick at least one part of the approved work."

const GONE = "This is no longer approved work. Remove it."

const section = (values: Record<string, string> = {}) => ({
  sections: [{ heading: "Results", text: "It works.", ...values }],
})

const list = (page: Page) => page.getByLabel("From approved work, section 1")

const search = (page: Page) =>
  page.getByRole("searchbox", { name: "Search From approved work" })

const picked = (page: Page) =>
  page.getByRole("list", { name: "From approved work picked" })

test("a part of approved work is found, picked and taken off with the keyboard alone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesisWithWork({ "CH-04": section() })

  const saved = async () =>
    JSON.stringify((await recordOf(project.id, "02G-CH-04"))?.payload)

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02G-CH-04`)
  await expect(page.getByText(PICK_ONE)).toBeVisible()

  await list(page).press("Enter")
  await expect(search(page)).toBeFocused()
  // Only the phase the chapter is about.
  await expect(page.getByRole("checkbox", { name: /^P1/ })).toHaveCount(0)

  await page.keyboard.type("zebra")
  await expect(page.getByText("Nothing fits")).toBeVisible()
  await search(page).fill("weighted")
  await expect(page.getByRole("checkbox")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(search(page)).toHaveValue("weighted")
  await page.keyboard.press("Tab")
  await expect(page.getByRole("checkbox", { name: PUGH })).toBeFocused()
  await page.keyboard.press("Space")
  await expect(page.getByText("1 of 10 picked")).toBeVisible()
  await page.keyboard.press("Escape")

  await expect(list(page)).toBeFocused()
  await expect(picked(page)).toContainText(`${PUGH}, version 1`)
  await expect(page.getByText(PICK_ONE)).toHaveCount(0)
  await expect.poll(saved).toContain("02B-P4.3:pugh")

  await page.reload()
  await expect(picked(page)).toContainText(PUGH)

  // Opened again, the whole list is there.
  await list(page).press("Enter")
  await expect(search(page)).toHaveValue("")
  await page.getByRole("checkbox", { name: PUGH }).press("Space")
  await page.keyboard.press("Escape")
  await expect(picked(page)).toHaveCount(0)
  await expect(page.getByText(PICK_ONE)).toBeVisible()
})

test("a pick that is gone says so until it is removed", async ({ page }) => {
  const { project, leader } = await makeThesisWithWork({
    "CH-04": section({ approved: "02B-P4.3:made-up" }),
  })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02G-CH-04`)
  await expect(picked(page)).toHaveText("Removed")
  await expect(page.getByText(GONE)).toBeVisible()
  await expect(page.getByText("made-up")).toHaveCount(0)

  await list(page).click()
  await page.getByRole("checkbox", { name: "Removed" }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByText(GONE)).toHaveCount(0)
  await expect(page.getByText(PICK_ONE)).toBeVisible()
})

test("the supervisor opens a pick from its link and changes nothing", async ({
  page,
}) => {
  const { project, supervisor } = await makeThesisWithWork({
    "CH-04": section({ approved: "02B-P4.3:pugh" }),
  })

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/thesis`)

  const row = page
    .getByRole("table", { name: "Chapters" })
    .getByRole("row")
    .filter({ hasText: "CH-04" })

  await expect(row).toContainText("P2 Concepts, version 1")

  await page.goto(`${project.path}/tools/02G-CH-04`)
  await expect(picked(page)).toContainText("version 1")
  await expect(
    page.getByRole("group", { name: "Section 1" }).getByRole("button")
  ).toHaveCount(0)

  await picked(page).getByRole("link", { name: PUGH }).click()
  await expect(page).toHaveURL(/\/tools\/02B-P4\.3$/)
  await expect(
    page.getByRole("heading", { name: "P4.3 Believe & Pugh" })
  ).toBeVisible()
})

test("the conclusions name the result and each skipped phase", async ({
  page,
}) => {
  const { project, supervisor } = await makeResearchThesis()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/04H-CH-09`)

  const box = page.getByRole("table", { name: "Results and skipped phases" })

  await expect(box).toContainText("The idea is not feasible")
  await expect(box).toContainText("The numbers are clear.")
  await expect(box.getByRole("row").filter({ hasText: "P6" })).toContainText(
    "Skipped"
  )
  await expect(box.getByRole("row").filter({ hasText: "P7" })).toContainText(
    "Skipped"
  )

  await page.goto(`${project.path}/tools/04H-CH-02`)
  await expect(page.getByText("Limitations and future work")).toHaveCount(0)
})

test("on a phone the picks and their list never scroll sideways", async ({
  page,
}) => {
  const { project, leader } = await makeThesisWithWork({
    "CH-04": section({ approved: "02B-P4.3:pugh, 02B-P4.3:risks" }),
  })

  await signIn(page, leader.email)
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(`${project.path}/tools/02G-CH-04`)
    await expect(picked(page)).toContainText(PUGH)
    expect(await sidewaysScroll(page)).toBe(0)
    await list(page).click()
    await expect(page.getByText("2 of 10 picked")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
