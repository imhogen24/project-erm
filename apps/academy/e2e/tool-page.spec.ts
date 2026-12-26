import {
  fillSignIn,
  joinProject,
  makePerson,
  makeProject,
  makeReadyProject,
  PASSWORD,
  putPhaseIn,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

const PHONE = { width: 375, height: 812 }

const phases = (page: Page) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByLabel("Phases", { exact: true })

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 1 })

const saved = (page: Page) => page.getByText("✓ Saved")

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

// No button that belongs to a whole phase.
async function expectNoPhaseButtons(page: Page) {
  for (const name of [/^Submit/, /^Approve/, /^Send back/, /^Withdraw/]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0)
  }

  await expect(page.getByRole("button", { name: /change/i })).toHaveCount(0)
  await expect(page.getByRole("link", { name: /PDF/ })).toHaveCount(0)
}

test("the menu lists the phases, and only an open one's screens are links", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(project.path)

  const tree = phases(page)

  for (const name of [
    "Brief and specifications",
    "Concepts",
    "Layout and calculations",
    "Simulation",
    "Parts list and drawings",
    "Prototype and tests",
    "Thesis and closing",
  ]) {
    await expect(tree.getByRole("button", { name })).toBeVisible()
  }

  await tree.getByRole("button", { name: "Concepts" }).click()
  await expect(tree.getByText("Concept note")).toBeVisible()
  await expect(tree.getByRole("link", { name: /Concept note/ })).toHaveCount(0)
  await tree.getByRole("button", { name: "Layout and calculations" }).click()
  await expect(tree.getByText("No screens yet")).toBeVisible()

  // The phase that is open starts open.
  await tree
    .getByRole("link", { name: "Not started: Problem and objective" })
    .click()
  await expect(heading(page, "S1 Problem and objective")).toBeVisible({
    timeout: 30_000,
  })

  // On a short window the menu scrolls as one, down to the last phase.
  await page.setViewportSize({ width: 1440, height: 600 })
  await tree.getByRole("button", { name: "Thesis and closing" }).click()
  expect(
    await tree.evaluate((element) => element.clientHeight)
  ).toBeGreaterThan(300)

  // One that is not leads back to the project, and one of another route or
  // none is not there.
  await page.goto(toolOf(project, "S3"))
  await expect(page).toHaveURL(project.path)
  await page.goto(toolOf(project, "S9"))
  await expect(heading(page, "Page not found")).toBeVisible()
})

test("a student types, which saves by itself, and nothing submits one screen", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))
  await page
    .getByLabel("Problem Statement")
    .fill("Peeling cassava by hand cuts the hands.")
  await expect(saved(page)).toBeVisible()
  await expectNoPhaseButtons(page)
  await page.reload()
  await expect(page.getByLabel("Problem Statement")).toHaveValue(
    "Peeling cassava by hand cuts the hands."
  )
  await expect(
    phases(page).getByRole("link", { name: "Draft: Problem and objective" })
  ).toBeVisible()
})

test("a row's total follows its quantity at once, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S2"))

  const cell = (name: string) => page.getByLabel(new RegExp(`^${name}`)).first()

  await cell("Unit Cost").focus()
  await page.keyboard.type("85")
  await cell("Qty").focus()
  await page.keyboard.type("4")
  await expect(cell("Total Cost")).toHaveValue("340.00")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("5")
  await expect(cell("Total Cost")).toHaveValue("425.00")
  // Enter in a field submits nothing.
  await page.keyboard.press("Enter")
  await expect(saved(page)).toBeVisible()

  const parts = (await recordOf(project.id, "S2"))?.payload.parts

  // The total is worked out, never stored.
  expect(parts).toEqual([{ quantity: 5, unitCost: 85 }])
})

test("a photo is uploaded and opened, and is not found by someone else", async ({
  page,
  browser,
}) => {
  const { project, leader, staff } = await makeReadyProject()
  const stranger = await makePerson("Yaw Frimpong")

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))

  await page.getByRole("button", { name: "Add row" }).click()

  await page
    .getByLabel(/^Description/)
    .first()
    .fill("Field visit photo")
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "field-visit.png",
    mimeType: "image/png",
    buffer: PIXEL,
  })
  await expect(page.getByText("field-visit.png").first()).toBeVisible()
  await expect(saved(page)).toBeVisible()

  const open = page.getByRole("link", { name: /^Open/ })

  await expect(open).toBeVisible()

  const address = await open.getAttribute("href")

  expect(address).toMatch(/^\/api\/files\/[\w-]+\?ref=file%3A[\w-]+$/)
  // Never the storage's own link.
  expect(await page.content()).not.toContain("ufs.sh")

  for (const { email, opens } of [
    { email: stranger.email, opens: "Your projects" },
    { email: staff.email, opens: "Supervisors to confirm" },
  ]) {
    const context = await browser.newContext()
    const other = await context.newPage()

    await signIn(other, email, opens)
    expect((await other.request.get(address!)).status()).toBe(404)
    await other.goto(toolOf(project, "S1"))
    await expect(heading(other, "Page not found")).toBeVisible()
    await context.close()
  }

  // Nor does the address give a file the record does not hold.
  const [path] = address!.split("?")

  expect(
    (await page.request.get(`${path}?ref=https://example.com/x`)).status()
  ).toBe(404)
})

test("a drawing is made and opened again", async ({ page }) => {
  const { project, leader } = await makeReadyProject()

  await standInForUploadThing(page, leader.id, project.id)
  // What the app reads back from the storage.
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({
          json: { type: "excalidraw", elements: [], appState: {}, files: {} },
        })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))
  await page.getByRole("button", { name: "Open canvas" }).click()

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
  await expect(saved(page)).toBeVisible()
  expect((await recordOf(project.id, "S1"))?.payload.systemBoundary).toEqual({
    scene: expect.stringMatching(/^file:/),
    image: expect.stringMatching(/^file:/),
  })

  await page.reload()
  await page.getByRole("button", { name: "Edit" }).click()
  await expect(dialog.locator("canvas.interactive")).toBeVisible({
    timeout: 60_000,
  })
})

test("an upload with no storage set up says so", async ({ page }) => {
  const { project, leader } = await makeReadyProject()

  await page.route("**/api/uploadthing?*", (route) =>
    route.fulfill({
      status: 500,
      json: { message: "Files cannot be uploaded right now." },
    })
  )
  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))

  await page.getByRole("button", { name: "Add row" }).click()

  await page.locator('input[type="file"]').first().setInputFiles({
    name: "field-visit.png",
    mimeType: "image/png",
    buffer: PIXEL,
  })
  await expect(
    page.getByText("Files cannot be uploaded right now.")
  ).toBeVisible()
})

test("the supervisor reads the screen and comments, and the student is told", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeReadyProject()

  await signIn(page, supervisor.email)
  await page.goto(toolOf(project, "S1"))
  await expect(page.getByText("Not started yet")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await signIn(theirs, leader.email)
  await theirs.goto(toolOf(project, "S1"))
  await theirs.getByLabel("Problem Statement").fill("Peeling by hand.")
  await expect(saved(theirs)).toBeVisible()

  await page.reload()
  await expect(page.getByLabel("Problem Statement")).toBeDisabled()

  for (const name of ["Open canvas", "Upload", "Add row"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0)
  }

  await expectNoPhaseButtons(page)
  await page.getByLabel("Add a comment").fill("Where was this measured?")
  await page.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(
    page.getByRole("article", { name: `Comment by ${supervisor.name}` })
  ).toContainText("Where was this measured?")

  await theirs.reload()
  await theirs.locator('[data-testid="notification-bell"]:visible').click()
  await theirs.getByText("New comment on S1").click()
  await expect(theirs).toHaveURL(/\/tools\/S1#comment-/)
  await expect(theirs.getByText("Where was this measured?")).toBeVisible()
  await context.close()
})

test("an observer reads the comments and has nothing to write in", async ({
  page,
  browser,
}) => {
  const { project, leader } = await makeReadyProject()
  const observer = await makePerson("Kofi Asante")

  await joinProject(project.id, leader, observer, "observer")
  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))
  await page.getByLabel("Problem Statement").fill("Peeling by hand.")
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await page.getByLabel("Add a comment").fill("Ready to read.")
  await page.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(page.getByText("Ready to read.")).toBeVisible()

  const context = await browser.newContext()
  const theirs = await context.newPage()

  await theirs.goto("/sign-in")
  await fillSignIn(theirs, observer.email, PASSWORD)
  await expect(theirs).not.toHaveURL(/sign-in/, { timeout: 30_000 })
  await theirs.goto(toolOf(project, "S1"))
  await expect(theirs.getByText("Ready to read.")).toBeVisible()
  await expect(theirs.getByLabel("Problem Statement")).toBeDisabled()
  await expect(theirs.getByLabel("Add a comment")).toHaveCount(0)
  await expect(theirs.getByRole("button", { name: /^Reply/ })).toHaveCount(0)
  await expect(theirs.getByRole("button", { name: "Resolve" })).toHaveCount(0)
  await context.close()
})

for (const state of ["in_review", "approved"] as const) {
  test(`with the phase ${state}, its screens open and a late save is refused`, async ({
    page,
  }) => {
    const { project, leader } = await makeReadyProject()

    await signIn(page, leader.email)
    await page.goto(toolOf(project, "S1"))
    await page.getByLabel("Problem Statement").fill("Peeling by hand.")
    await expect(saved(page)).toBeVisible()

    // Submitted by someone else, while this page is still open.
    await putPhaseIn(project.id, state)
    await page.getByLabel("Problem Statement").fill("Too late.")
    await expect(
      page.getByText("Not saved. This phase is not open.")
    ).toBeVisible()
    expect((await recordOf(project.id, "S1"))?.payload.problemStatement).toBe(
      "Peeling by hand."
    )

    page.on("dialog", (dialog) => void dialog.accept())
    await page.goto(project.path)
    await phases(page)
      .getByRole("link", { name: /Problem and objective/ })
      .click()
    await expect(heading(page, "S1 Problem and objective")).toBeVisible()
    await expect(page.getByLabel("Problem Statement")).toBeDisabled()
    await expect(page.getByLabel("Problem Statement")).toHaveValue(
      "Peeling by hand."
    )
    await page.getByLabel("Add a comment").fill("What happens now?")
    await page.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(page.getByText("What happens now?")).toBeVisible()
    await page.goto(toolOf(project, "S2"))
    await expect(page.getByText("Not started yet")).toBeVisible()
  })
}

test("a project that is not ready has no screen to open", async ({ page }) => {
  const leader = await makePerson("Kwaku Boateng")
  const project = await makeProject(leader)

  await signIn(page, leader.email)
  await page.goto(toolOf(project, "S1"))
  await expect(page).toHaveURL(project.path)
  await expect(
    phases(page).getByRole("link", { name: /Problem and objective/ })
  ).toHaveCount(0)
})

test("on a phone each row is a card, the menu has the phases, and nothing scrolls sideways", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await page.setViewportSize(PHONE)
  await signIn(page, leader.email)

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto(toolOf(project, "S2"))
    await expect(heading(page, "S2 Parts and cost")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
  }

  // Stacked: the quantity is under the name, not beside it.
  const name = (await page
    .getByLabel(/^Part \/ Component Name/)
    .first()
    .boundingBox())!

  const quantity = (await page.getByLabel(/^Qty/).first().boundingBox())!

  expect(quantity.y).toBeGreaterThan(name.y + name.height)

  await page.getByRole("button", { name: "Menu" }).click()
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: /Problem and objective/ })
    .click()
  await expect(heading(page, "S1 Problem and objective")).toBeVisible({
    timeout: 30_000,
  })
  expect(await sidewaysScroll(page)).toBe(0)
})
