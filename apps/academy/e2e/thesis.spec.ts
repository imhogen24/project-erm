import {
  makePerson,
  makeStaff,
  recordOf,
  sidewaysScroll,
  signIn,
  makeReadyProject,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { makeResearchThesis, makeThesis } from "./support/thesis"
import { standInForUploadThing } from "./support/upload-thing"

const PHONE = { width: 375, height: 812 }

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const section = (heading: string, text = "It works.") => ({ heading, text })

const block = (page: Page, number: number) =>
  page.getByRole("group", { name: `Section ${number}`, exact: true })

const heading = (page: Page, number: number) =>
  block(page, number).getByLabel("Heading")

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const saved = (page: Page) =>
  expect(page.getByText("Saved", { exact: false }).first()).toBeVisible({
    timeout: 30_000,
  })

const tree = (page: Page) => page.getByLabel("Phases").first()

const row = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Chapters" })
    .getByRole("row")
    .filter({ hasText: id })

test("a section is written, moved with the keyboard alone, and removed", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis()
  const chapter = `${project.path}/tools/02G-CH-04`

  const headings = async () => {
    const record = await recordOf(project.id, "02G-CH-04")
    // SAFETY: a chapter's sections are a list of rows.
    const rows = (record?.payload.sections ?? []) as { heading?: string }[]

    return rows.map((each) => each.heading)
  }

  await signIn(page, leader.email)
  await page.goto(chapter)
  await expect(
    page.getByRole("heading", { name: "CH-04 Concept Synthesis & Selection" })
  ).toBeVisible()
  await expect(block(page, 1)).toBeVisible()
  await expect(block(page, 1).getByRole("alert")).toHaveCount(0)
  await expect(button(page, "Move up, section 1")).toHaveCount(0)
  await expect(button(page, "Move down, section 1")).toHaveCount(0)

  // What is missing is said at once, and goes once it is there.
  await heading(page, 1).fill("Comparing the concepts")
  await expect(block(page, 1)).toContainText(
    "Write a text, pick approved work or add a picture."
  )
  await block(page, 1).getByLabel("Text").fill("Both scores agree.")
  await expect(block(page, 1).getByRole("alert")).toHaveCount(0)

  await button(page, "Add section").press("Enter")
  await expect(heading(page, 2)).toBeFocused()
  await heading(page, 2).fill("The chosen one")
  await block(page, 2).getByLabel("Text").fill("Concept 2.")
  await expect
    .poll(headings)
    .toEqual(["Comparing the concepts", "The chosen one"])

  await page.reload()
  await expect(heading(page, 2)).toHaveValue("The chosen one")

  await button(page, "Move up, section 2").press("Enter")
  await expect(heading(page, 1)).toHaveValue("The chosen one")
  await expect(button(page, "Move down, section 1")).toBeFocused()
  await expect
    .poll(headings)
    .toEqual(["The chosen one", "Comparing the concepts"])

  await button(page, "Remove section 1").press("Enter")
  await expect(page.getByRole("alertdialog")).toContainText("Remove section 1?")
  await button(page, "Keep it").press("Enter")
  await expect(button(page, "Remove section 1")).toBeFocused()
  await button(page, "Remove section 1").press("Enter")
  await button(page, "Remove").press("Enter")
  await expect(heading(page, 1)).toHaveValue("Comparing the concepts")
  await expect(button(page, "Remove section 1")).toBeFocused()

  await button(page, "Remove section 1").press("Enter")
  await button(page, "Remove").press("Enter")
  await expect(button(page, "Add section")).toBeFocused()
  await expect(page.getByText("Add at least one section.")).toBeVisible()
  await button(page, "Add section").press("Enter")
  await expect(page.getByText("Add at least one section.")).toHaveCount(0)
})

test("a canvas moves with its section and asks what it shows", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis({
    "CH-08": { sections: [section("Build"), { heading: "Rig" }] },
  })

  await standInForUploadThing(page, leader.id, project.id)
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({
          json: { type: "excalidraw", elements: [], appState: {}, files: {} },
        })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(block(page, 2)).toContainText(
    "Write a text, pick approved work or add a picture."
  )
  await block(page, 2).getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await dialog.getByTitle(/^Rectangle/).click()

  const box = (await canvas.boundingBox())!

  await page.mouse.move(box.x + 300, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + 420, box.y + 300, { steps: 5 })
  await page.mouse.up()
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })

  await expect(block(page, 2)).toContainText("Say what the picture shows.")
  await block(page, 2).getByLabel("Caption").fill("Test rig in the workshop")
  await expect(block(page, 2).getByRole("alert")).toHaveCount(0)

  await button(page, "Move up, section 2").click()
  await expect(
    block(page, 1).getByRole("button", { name: "Edit" })
  ).toBeVisible()
  await expect(
    block(page, 2).getByRole("button", { name: "Open canvas" })
  ).toBeVisible()

  await expect
    .poll(async () => (await recordOf(project.id, "02G-CH-08"))?.payload)
    .toMatchObject({
      sections: [
        {
          heading: "Rig",
          caption: "Test rig in the workshop",
          picture: { image: expect.stringMatching(/^file:/) },
        },
        { heading: "Build" },
      ],
    })
})

test("the page lists the chapters with their numbers, state and pages", async ({
  page,
}) => {
  const { project, leader } = await makeThesis({
    "CH-02": { sections: [section("Summary")], pages: 2 },
    "CH-04": { sections: [section("Comparing the concepts")], pages: 10 },
  })

  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/02G`)

  const links = tree(page).getByRole("link")

  await expect(links.nth(0)).toHaveText("Checks and sign-off")
  await expect(links.nth(1)).toHaveText("Thesis")
  await links.nth(1).click()
  await expect(page).toHaveURL(/\/thesis$/)
  await expect(
    tree(page).getByRole("link", { name: "Thesis", exact: true })
  ).toHaveAttribute("aria-current", "page")

  await expect(row(page, "CH-04")).toContainText(
    "2 Concept Synthesis & Selection"
  )
  await expect(row(page, "CH-04")).toContainText("Drafting")
  await expect(row(page, "CH-05")).toContainText("Not started")

  const totals = page.getByRole("region", { name: "Totals", exact: true })

  await expect(totals).toContainText("0 / 10")
  await expect(totals).toContainText("12")

  await tree(page).getByText("Chapters", { exact: true }).click()
  await expect(tree(page).getByRole("link")).toHaveCount(12)

  await row(page, "CH-10").getByRole("link").click()
  await expect(
    page.getByRole("heading", { name: "References", exact: true })
  ).toBeVisible()
  await page.locator("#standards").click()
  await page.getByRole("checkbox", { name: /^ISO 12100/ }).click()
  await page.keyboard.press("Escape")
  await expect(
    page.getByRole("list", { name: "Standards and methods picked" })
  ).toContainText("ISO 12100")
  await page.getByLabel("Estimated pages").fill("201")
  await expect(
    page.getByText("Enter a whole number from 1 to 200.")
  ).toBeVisible()
  await page.getByLabel("Estimated pages").fill("18")
  await expect(
    page.getByText("Enter a whole number from 1 to 200.")
  ).toHaveCount(0)
  await saved(page)
  await expect
    .poll(async () => (await recordOf(project.id, "02G-CH-10"))?.payload)
    .toMatchObject({ standards: "iso-12100", pages: 18 })

  await page.goto(`${project.path}/tools/02G-CH-09`)
  await expect(block(page, 1)).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "References", exact: true })
  ).toHaveCount(0)
})

test("the supervisor only reads, and nobody else finds the page", async ({
  page,
  browser,
}) => {
  test.slow()

  const { project, supervisor } = await makeThesis({
    "CH-02": { sections: [section("Summary", "One.\n\nTwo.")] },
  })

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/02G-CH-02`)
  await expect(block(page, 1)).toContainText("Summary")
  await expect(block(page, 1)).toContainText("Two.")
  await expect(block(page, 1).getByRole("textbox")).toHaveCount(0)
  await expect(block(page, 1).getByRole("button")).toHaveCount(0)
  await expect(button(page, "Add section")).toHaveCount(0)

  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  const other = await (await browser.newContext()).newPage()

  await signIn(other, staff.email, "Supervisors to confirm or replace")
  await other.goto(`${project.path}/thesis`)
  await expect(other.getByText("Page not found")).toBeVisible()
})

test("before the last phase opens there is no thesis yet", async ({ page }) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/thesis`)
  await expect(page.getByText("Page not found")).toBeVisible()

  await page.goto(`${project.path}/phases/02G`)

  const link = tree(page).getByText("Thesis", { exact: true })

  await expect(link).toBeVisible()
  await expect(tree(page).getByRole("link", { name: "Thesis" })).toHaveCount(0)
})

test("research that stopped early leaves two chapters out", async ({
  page,
}) => {
  const { project, leader } = await makeResearchThesis()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/thesis`)
  await expect(row(page, "CH-07")).toContainText("Left out")
  await expect(row(page, "CH-07")).toContainText("P6 was skipped.")
  await expect(row(page, "CH-08")).toContainText("P7 was skipped.")
  await expect(row(page, "CH-07").getByRole("link")).toHaveCount(0)
  await expect(row(page, "CH-09")).toContainText("6 Conclusions")

  await tree(page).getByText("Chapters", { exact: true }).click()
  await expect(
    tree(page).getByRole("link", { name: /Conclusions, Limitations/ })
  ).toBeVisible()
  await expect(tree(page).getByText(/Proof-of-Concept Rig/)).toHaveCount(0)

  await page.goto(`${project.path}/tools/04H-CH-07`)
  await expect(page.getByText("Page not found")).toBeVisible()
})

test("on a phone nothing scrolls sideways, in light and dark", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis({
    "CH-02": {
      sections: [section("S".repeat(200), "W".repeat(300)), section("Two")],
    },
    "CH-10": { standards: "iso-12100, asme-vv-10", sources: [{}] },
  })

  await signIn(page, leader.email)

  for (const viewport of [PHONE, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport)

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })

      for (const path of ["thesis", "tools/02G-CH-02", "tools/02G-CH-10"]) {
        await page.goto(`${project.path}/${path}`)
        await expect(page.locator("main, [role=table]").first()).toBeVisible()
        expect(await sidewaysScroll(page)).toBe(0)
      }
    }
  }
})
