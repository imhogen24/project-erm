import type { OwnStandardFields } from "@/lib/own-standards"
import { addStandard } from "@/server/standards/change-standards"

import {
  asPerson,
  joinWorkspace,
  makePerson,
  makeProject,
  makeReadyProject,
  makeWorkspace,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"

const PHONE = { width: 375, height: 812 }

const QUESTION = "Your latest changes are not saved yet. Leave anyway?"

const panel = (page: Page) =>
  page.getByRole("dialog", { name: "Standards and methods" })

const count = (page: Page) =>
  panel(page).getByRole("status").filter({ hasText: /entr/ })

const search = (page: Page) => panel(page).getByRole("searchbox")

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const row = (page: Page, text: string) =>
  page.getByRole("table").getByRole("row").filter({ hasText: text })

const openPanel = (page: Page) =>
  page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Standards and methods" })
    .click()

const box = (page: Page, name: string) =>
  panel(page).getByRole("region", { name, exact: true })

const WELDS: OwnStandardFields = {
  kind: "standard",
  code: "WS-01",
  name: "Welds on food machines",
  usedFor: "Checking welds that touch food",
  text: "Grind <b>every</b> weld.\n\nLook at it under a lamp.",
}

const MOISTURE: OwnStandardFields = {
  kind: "method",
  code: "",
  name: "Cassava moisture check",
  usedFor: "Deciding when chips are dry",
  text: "",
}

async function write(
  workspaceId: string,
  owner: { id: string },
  entries: OwnStandardFields[]
) {
  await withDatabase(async (database) => {
    for (const entry of entries) {
      await addStandard({
        ctx: asPerson(database, owner),
        input: { ...entry, workspaceId },
      })
    }
  })
}

async function begin(name = "Dryer Works Studio") {
  const owner = await makePerson("Selorm Adzaku")
  const workspace = await makeWorkspace(owner.id, name)

  await putOnPlan(workspace.id, "studio_ai")

  return { owner, workspace, path: `${workspace.path}/standards` }
}

test("the owner writes, edits and removes an entry, and the panel follows", async ({
  page,
}) => {
  test.slow()

  const { owner, path } = await begin()
  const dialog = page.getByRole("dialog", { name: "Add entry" })
  const field = (name: string) => dialog.getByLabel(name)
  const send = dialog.getByRole("button", { name: "Add entry" })

  await signIn(page, owner.email)

  const links = page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("link", { name: /^(Standards library|Plan)$/ })

  await expect(links).toHaveText(["Standards library", "Plan"])
  await links.first().click()
  await expect(page).toHaveURL(path)
  await expect(page.getByText("No entries yet")).toBeVisible()
  await expect(
    page.getByText("Press Add entry to write the first one.")
  ).toBeVisible()

  // An untouched dialog closes without a question.
  await button(page, "Add entry").click()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)
  await expect(button(page, "Add entry")).toBeFocused()

  // In a hurry: each needed field is marked, and each message goes with its answer.
  await button(page, "Add entry").click()
  await send.click()
  await expect(dialog.getByText("Choose one.")).toBeVisible()
  await expect(field("Kind")).toHaveAttribute("aria-invalid", "true")
  await expect(field("Used for")).toHaveAttribute("aria-invalid", "true")
  await field("Name").fill(WELDS.name)
  await expect(dialog.getByText("Enter a name.")).toHaveCount(0)
  await field("Kind").click()
  await page.getByRole("option", { name: "Standard" }).click()
  await expect(dialog.getByText("Choose one.")).toHaveCount(0)
  await field("Code").fill(WELDS.code)
  await field("Used for").fill(WELDS.usedFor)
  await field("What it says").fill(WELDS.text)

  // Closing it asks, and Stay keeps the text and the focus.
  await page.keyboard.press("Escape")

  const question = page.getByRole("alertdialog", { name: QUESTION })

  await question.getByRole("button", { name: "Stay" }).click()
  await expect(question).toHaveCount(0)
  await expect(field("What it says")).toHaveValue(WELDS.text)
  await expect(field("What it says")).toBeFocused()

  // The same after a click beside the dialog.
  await page.mouse.click(5, 5)
  await question.getByRole("button", { name: "Stay" }).click()
  await expect(question).toHaveCount(0)
  await expect(field("What it says")).toBeFocused()

  await send.click()
  await expect(dialog).toHaveCount(0)
  await expect(row(page, "WS-01")).toContainText("Selorm Adzaku")
  await expect(button(page, "Add entry")).toBeFocused()

  // The panel has it at once, as typed. Closed, the focus is on the name again.
  await button(page, WELDS.name).click()
  await expect(panel(page)).toContainText("FromDryer Works Studio")
  await expect(panel(page)).toContainText("Grind <b>every</b> weld.")
  await page.keyboard.press("Escape")
  await expect(button(page, WELDS.name)).toBeFocused()

  // The same code is refused under its field, and the text stays.
  await button(page, "Add entry").click()
  await field("Kind").click()
  await page.getByRole("option", { name: "Method" }).click()
  await field("Code").fill("ws 01")
  await field("Name").fill("Another weld")
  await field("Used for").fill("Something")
  await send.click()

  const same = dialog.getByText(
    "This library already has an entry with the code WS-01."
  )

  await expect(same).toBeVisible()
  await expect(field("Name")).toHaveValue("Another weld")
  await expect(field("Code")).toBeFocused()
  await field("Code").fill("WS-011")
  await expect(same).toHaveCount(0)
  await dialog.getByRole("button", { name: "Close" }).click()
  await question.getByRole("button", { name: "Leave" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(button(page, "Add entry")).toBeFocused()

  // A second tab opened earlier may not overwrite an edit.
  const label = "WS-01 Welds on food machines"
  const old = await page.context().newPage()
  const editing = (tab: Page) => tab.getByRole("dialog", { name: "Edit entry" })

  await old.goto(path)
  await button(page, `Edit ${label}`).click()
  await editing(page).getByLabel("Name").fill("Welds that touch food")
  await editing(page).getByRole("button", { name: "Save" }).click()
  await expect(editing(page)).toHaveCount(0)
  await expect(row(page, "Welds that touch food")).toBeVisible()
  await button(old, `Edit ${label}`).click()
  await editing(old).getByLabel("Name").fill("Seams")
  await editing(old).getByRole("button", { name: "Save" }).click()
  await expect(
    editing(old).getByText("This was changed already. Reload the page.")
  ).toBeVisible()
  await expect(editing(old).getByLabel("Name")).toHaveValue("Seams")
  await old.close()

  // Two edits right after each other are both kept.
  await button(page, "Edit WS-01 Welds that touch food").click()
  await editing(page).getByLabel("Code").fill("WS-02")
  await editing(page).getByRole("button", { name: "Save" }).click()
  await expect(editing(page)).toHaveCount(0)
  // It is as it was left, on that entry, with what was just saved.
  await openPanel(page)
  await expect(
    panel(page).getByRole("heading", { name: "WS-02 Welds that touch food" })
  ).toBeVisible()
  await button(page, "All standards and methods").click()
  await expect(count(page)).toHaveText("32 entries")
  await expect(box(page, "Dryer Works Studio")).toContainText("WS-02")
  await page.keyboard.press("Escape")

  // Removing it asks first, and the focus goes on.
  await button(page, "Remove WS-02 Welds that touch food").click()

  const asks = page.getByRole("alertdialog", {
    name: "Remove WS-02 Welds that touch food?",
  })

  await expect(asks).toContainText(
    "Teams no longer find it in Standards and methods."
  )
  await asks.getByRole("button", { name: "Remove" }).click()
  await expect(page.getByText("No entries yet")).toBeVisible()
  await expect(button(page, "Add entry")).toBeFocused()
  await openPanel(page)
  await expect(count(page)).toHaveText("31 entries")
  await expect(box(page, "Dryer Works Studio")).toHaveCount(0)
})

test("a supervisor finds them on that project only, and Search does too", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeReadyProject()
  const { workspace } = project

  await putOnPlan(workspace.id, "studio_ai")
  await write(workspace.id, leader, [
    WELDS,
    { ...WELDS, code: "ISO 12100", name: "Machine guards" },
    MOISTURE,
  ])

  await signIn(page, supervisor.email, "Your projects")

  const refused = await page.goto(`${workspace.path}/standards`)

  expect(refused?.status()).toBe(404)
  await expect(page.getByText("Page not found")).toBeVisible()

  await page.goto(project.path)
  await openPanel(page)
  await expect(count(page)).toHaveText("34 entries")
  await expect(panel(page).getByRole("region").first()).toHaveAccessibleName(
    workspace.name
  )
  await search(page).fill("iso12100")
  await expect(count(page)).toHaveText("2 entries")
  await search(page).fill("")
  await page.keyboard.press("Escape")

  // Right after changing page, without a reload.
  await page.getByRole("link", { name: "Your projects" }).first().click()
  await page
    .getByRole("link", { name: /^Phases to review/ })
    .first()
    .click()
  await expect(
    page.getByRole("heading", { name: "Phases to review", level: 1 })
  ).toBeVisible()
  await openPanel(page)
  await expect(count(page)).toHaveText("31 entries")
  await expect(box(page, workspace.name)).toHaveCount(0)

  // Search names the workspace, and opens the panel on the entry.
  await page.goto(project.path)
  await page.keyboard.press("Control+k")

  const menu = page.getByRole("dialog", { name: "Search" })

  await menu.getByRole("combobox").fill("ws01")
  await expect(menu.getByRole("option")).toHaveText([
    `WS-01${WELDS.name}, ${workspace.name}`,
  ])
  await page.keyboard.press("Enter")
  await expect(
    panel(page).getByRole("heading", { name: `WS-01 ${WELDS.name}` })
  ).toBeVisible()
})

test("with the connection cut, IMHOGEN's entries stay and Try again brings the others", async ({
  page,
  context,
}) => {
  const { owner, workspace, path } = await begin()

  await write(workspace.id, owner, [WELDS])
  await signIn(page, owner.email)
  await page.goto(path)
  await context.setOffline(true)
  await openPanel(page)

  const failed = panel(page).getByText(
    "Your workspace's entries could not be loaded."
  )

  await expect(failed).toBeVisible()
  await expect(count(page)).toHaveText("31 entries")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Control+k")
  await expect(
    page.getByText(
      "Your workspace's standards could not be loaded. Close the menu and open it again."
    )
  ).toBeVisible()
  await page.keyboard.press("Escape")
  await openPanel(page)
  await expect(failed).toBeVisible()
  await context.setOffline(false)
  await panel(page).getByRole("button", { name: "Try again" }).click()
  await expect(count(page)).toHaveText("32 entries")
  await expect(box(page, workspace.name).getByRole("heading")).toBeFocused()
})

test("after the plan's last day a member reads them, and the owner only removes", async ({
  page,
}) => {
  const { owner, workspace, path } = await begin()
  const member = await makePerson("Naa Lamptey")
  const refusal = "Academy Free does not include its own standards library."

  await write(workspace.id, owner, [WELDS, MOISTURE])
  await joinWorkspace(workspace.id, owner.id, member.id)

  await signIn(page, member.email)
  await page.goto(path)
  await expect(page.getByText(refusal)).toHaveCount(0)
  await expect(row(page, "WS-01")).toBeVisible()
  await expect(button(page, "Add entry")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^(Edit|Remove) / })
  ).toHaveCount(0)
  await button(page, WELDS.name).click()
  await expect(panel(page)).toContainText("Look at it under a lamp.")

  await putOnPlan(workspace.id, "studio_ai", "2026-01-01")
  await page.context().clearCookies()
  await signIn(page, owner.email)
  await page.goto(path)
  await expect(page.getByText(refusal)).toBeVisible()
  await expect(button(page, "Add entry")).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Edit / })).toHaveCount(0)

  for (const label of ["WS-01 Welds on food machines", MOISTURE.name]) {
    await button(page, `Remove ${label}`).click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove" })
      .click()
    await expect(row(page, label.replace("WS-01 ", ""))).toHaveCount(0)
  }

  // Nothing is left, so the page is that of a plan without the library.
  const plans = page.getByRole("link", { name: "See plans" })

  await expect(page.getByText(refusal)).toBeVisible()
  await expect(plans).toBeFocused()
  await expect(
    page.getByRole("link", { name: "Standards library" })
  ).toHaveCount(0)
  await plans.click()
  await expect(page).toHaveURL(`${workspace.path}/plan`)
})

for (const colorScheme of ["light", "dark"] as const) {
  test(`fits a phone, in ${colorScheme}`, async ({ page }) => {
    const { owner, workspace, path } = await begin(
      "Dryer Works Studio of the Whole Department"
    )

    await write(workspace.id, owner, [
      { ...WELDS, code: "W".repeat(40), name: "Weld".repeat(30) },
      MOISTURE,
    ])
    await page.setViewportSize(PHONE)
    await page.emulateMedia({ colorScheme })
    await signIn(page, owner.email)
    await page.goto(path)
    await expect(row(page, "Weld")).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
    await button(page, `Edit ${MOISTURE.name}`).click()
    await expect(page.getByRole("dialog", { name: "Edit entry" })).toBeVisible()
    expect(await sidewaysScroll(page)).toBe(0)
    await page.keyboard.press("Escape")
    await button(page, MOISTURE.name).click()
    await expect(panel(page)).toContainText("Placeholder")
    await button(page, "All standards and methods").click()
    await expect(count(page)).toHaveText("33 entries")
    expect(await sidewaysScroll(page)).toBe(0)
  })
}

test("another team's page never shows them", async ({ page }) => {
  const { owner, workspace } = await begin()

  await write(workspace.id, owner, [WELDS])

  // The same person leads a project of another workspace.
  const project = await makeProject(owner)

  await signIn(page, owner.email)
  await page.goto(`${workspace.path}/standards`)
  await openPanel(page)
  await expect(count(page)).toHaveText("32 entries")
  await page.goto(project.path)
  await openPanel(page)
  await expect(count(page)).toHaveText("31 entries")
})
