import { GEMBA_AND_ISSUES } from "@/lib/tool-id"

import {
  makeCompletePhase,
  makeReadyProject,
  putOnPlan,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { exportButton } from "./support/export"
import { makeProcessPhase } from "./support/process"
import { expect, test, type Page } from "./support/test"

const UNDO = "ControlOrMeta+z"

const REDO = "ControlOrMeta+Shift+z"

const SAVE = "ControlOrMeta+s"

const FINDING = "Observed Reality / Floor Finding, row 3"

const button = (page: Page, name: "Undo" | "Redo") =>
  page.locator(".look-tool-actions").getByRole("button", { name, exact: true })

const total = (page: Page, name: string) =>
  page.getByLabel(name, { exact: true })

const saved = (page: Page) => page.getByText("✓ Saved")

const rowOf = (page: Page, id: string) =>
  page.getByRole("table", { name: /^Gemba observation/ }).getByText(id, {
    exact: true,
  })

async function openGemba(page: Page) {
  const made = await makeProcessPhase()
  const path = `${made.project.path}/tools/${GEMBA_AND_ISSUES}`

  await signIn(page, made.leader.email)
  await page.goto(path)
  await expect(total(page, "SOP deviations")).toHaveText("4")

  const observations = async () =>
    JSON.stringify((await recordOf(made.project.id, GEMBA_AND_ISSUES))?.payload)

  return { ...made, path, observations }
}

test("an undo brings an answer and its totals back, also after a save, and redo takes them away", async ({
  page,
}) => {
  await openGemba(page)

  const finding = page.getByLabel(FINDING)
  const before = await finding.inputValue()

  await expect(button(page, "Undo")).toBeDisabled()
  await expect(button(page, "Redo")).toBeDisabled()

  await finding.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await expect(total(page, "SOP deviations")).toHaveText("3")
  await expect(saved(page)).toBeVisible()

  // From another place on the page the focus goes to the answer.
  await page.getByRole("heading", { level: 1 }).click()
  await page.keyboard.press(UNDO)
  await expect(finding).toHaveValue(before)
  await expect(finding).toBeFocused()
  await expect(total(page, "SOP deviations")).toHaveText("4")
  await expect(button(page, "Undo")).toBeDisabled()

  await page.keyboard.press("Control+y")
  await expect(finding).toHaveValue("")
  await expect(total(page, "SOP deviations")).toHaveText("3")

  await button(page, "Undo").click()
  await expect(finding).toHaveValue(before)
  await expect(finding).toBeFocused()
  await button(page, "Redo").click()
  await expect(finding).toHaveValue("")
  await expect(button(page, "Redo")).toBeDisabled()

  await page.keyboard.press(SAVE)
  await expect(saved(page)).toBeVisible()
  await page.reload()
  await expect(finding).toHaveValue("")
  await expect(total(page, "SOP deviations")).toHaveText("3")
  // The steps go with the page.
  await expect(button(page, "Undo")).toBeDisabled()
})

test("letters typed quickly are one step, a pause starts another, and a new change empties redo", async ({
  page,
}) => {
  await openGemba(page)

  const finding = page.getByLabel(FINDING)
  const before = await finding.inputValue()

  await finding.focus()
  await page.keyboard.press("End")
  await page.keyboard.type("abc")
  await expect(finding).toHaveValue(`${before}abc`)
  await page.waitForTimeout(1200)
  await page.keyboard.type("de")
  await page.keyboard.press(UNDO)
  await expect(finding).toHaveValue(`${before}abc`)
  await page.keyboard.press(UNDO)
  await expect(finding).toHaveValue(before)
  await page.keyboard.press(REDO)
  await expect(finding).toHaveValue(`${before}abc`)

  await page.getByLabel("Witness, row 1").fill("Kofi")
  await expect(button(page, "Redo")).toBeDisabled()
})

test("a new row that was saved goes away again without an error", async ({
  page,
}) => {
  const { observations } = await openGemba(page)

  await page.getByRole("button", { name: "Add row" }).first().click()
  await expect(rowOf(page, "OBS-06")).toBeVisible()
  await expect(saved(page)).toBeVisible()
  await expect.poll(observations).toContain("OBS-06")
  await page.getByLabel("Witness, row 6").fill("Kofi")
  await expect.poll(observations).toContain("Kofi")

  while (await button(page, "Undo").isEnabled()) {
    await page.keyboard.press(UNDO)
  }

  await expect(rowOf(page, "OBS-06")).toHaveCount(0)
  await expect(
    page.getByRole("table", { name: /^Gemba observation/ })
  ).toBeFocused()
  await expect.poll(observations).not.toContain("OBS-06")
  await expect(saved(page)).toBeVisible()

  // Again and again, across the saves.
  await page.keyboard.press(REDO)
  await page.keyboard.press(REDO)
  await expect.poll(observations).toContain("Kofi")
  await expect(saved(page)).toBeVisible()
  await expect(page.getByText(/^Not saved/)).toHaveCount(0)
})

test("a row that a save removed comes back with a new ID, also when it is saved meanwhile", async ({
  page,
}) => {
  const { observations } = await openGemba(page)
  const second = await page.getByLabel(/^Observed Reality.*row 2$/).inputValue()

  await page.getByRole("button", { name: "Remove OBS-02" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect.poll(observations).not.toContain("OBS-02")
  await expect(saved(page)).toBeVisible()
  await page.keyboard.press(UNDO)
  await expect(page.getByLabel(/^Observed Reality.*row 2$/)).toHaveValue(second)
  await expect(rowOf(page, "OBS-06")).toBeVisible()
  await expect.poll(observations).toContain("OBS-06")

  // Taken away and back once more, at once: nothing was saved in between.
  await page.keyboard.press(REDO)
  await page.keyboard.press(UNDO)
  await expect(rowOf(page, "OBS-06")).toBeVisible()
  await page.keyboard.press(SAVE)
  await expect(saved(page)).toBeVisible()
  await expect(page.getByText(/^Not saved/)).toHaveCount(0)
})

test("Ctrl+S saves at once, answers when there is nothing to save, and keeps the browser's window away", async ({
  page,
}) => {
  const { project, observations } = await openGemba(page)

  const prevented = () =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          window.addEventListener(
            "keydown",
            (event) => {
              if (event.key === "s") {
                resolve(event.defaultPrevented)
              }
            },
            { once: false }
          )
          document.body.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "s",
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            })
          )
        })
    )

  // Nobody typed yet.
  await page.keyboard.press(SAVE)
  await expect(saved(page)).toBeVisible()

  await page.getByLabel("Witness, row 1").fill("Kofi Mensah-Late")
  await page.keyboard.press(SAVE)
  await expect.poll(observations).toContain("Kofi Mensah-Late")
  await expect(saved(page)).toBeVisible()
  expect(await prevented()).toBe(true)

  // Also where nothing can be saved.
  await page.goto(project.path)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  expect(await prevented()).toBe(true)
})

test("the keys belong to a pop-up and to a comment while one is typed in", async ({
  page,
}) => {
  await openGemba(page)

  const finding = page.getByLabel(FINDING)
  const before = await finding.inputValue()

  await page.getByLabel("Witness, row 1").fill("Kofi")
  await finding.click()

  const popUp = page.getByRole("dialog").getByRole("textbox")

  await expect(popUp).toBeFocused()
  await page.keyboard.press("End")
  await page.keyboard.type("x")
  await expect(popUp).toHaveValue(/x/)
  await page.keyboard.press(UNDO)
  await expect(popUp).toHaveValue(before)
  await expect(page.getByLabel("Witness, row 1")).toHaveValue("Kofi")

  // Done is one step.
  await popUp.fill("Nobody knew why.")
  await page.getByRole("button", { name: "Done" }).click()
  await expect(finding).toHaveValue("Nobody knew why.")
  await page.keyboard.press(UNDO)
  await expect(finding).toHaveValue(before)
  await expect(page.getByLabel("Witness, row 1")).toHaveValue("Kofi")

  const comment = page.getByLabel("Add a comment")

  await comment.click()
  await page.keyboard.type("Why")
  await page.keyboard.press(UNDO)
  await expect(comment).not.toHaveValue("Why")
  await expect(page.getByLabel("Witness, row 1")).toHaveValue("Kofi")
})

test("whoever only reads has Export and no Undo, and the head fits at every width", async ({
  page,
}) => {
  test.slow()

  const { leader, supervisor, path } = await openGemba(page)

  for (const [email, isTeam] of [
    [leader.email, true],
    [supervisor.email, false],
  ] as const) {
    await page.context().clearCookies()
    await signIn(page, email)

    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme })
      await page.goto(path)
      await expect(exportButton(page)).toBeVisible()
      await expect(button(page, "Undo")).toHaveCount(isTeam ? 1 : 0)

      // Whoever only reads gets a date as text, like every other cell.
      if (!isTeam) {
        const day = page.locator("main .date-trigger").first()

        await expect(day).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)")
        await expect(day).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
        await expect(day).toHaveCSS("padding-left", "0px")
      }

      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        expect(await sidewaysScroll(page), `at ${width}px`).toBe(0)
      }
    }
  }
})

test("minutes in the panel have their own steps and save, and the page behind stays", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeCompletePhase()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02A-P1.6`)

  const unit = page.locator("main").getByLabel("Unit, row 1", { exact: true })

  await unit.fill("tonnes")
  await page
    .getByRole("complementary", { name: "Sidebar" })
    .getByRole("button", { name: "Minutes", exact: true })
    .click()

  const panel = page.getByRole("dialog", { name: "Meeting minutes" })

  await panel.getByRole("button", { name: "New minutes" }).click()

  const choice = page.getByRole("dialog", { name: "New minutes" })

  await choice.getByRole("radio", { name: "Blank page" }).click()
  await choice.getByRole("button", { name: "Create" }).click()

  const title = panel.getByLabel("Title")

  await expect(title).toHaveValue("Blank page")
  await expect(panel.getByRole("button", { name: "Undo" })).toBeDisabled()
  await title.fill("Workshop session")
  await page.keyboard.press(SAVE)
  await expect(panel.getByText("✓ Saved")).toBeVisible()
  await page.keyboard.press(UNDO)
  await expect(title).toHaveValue("Blank page")
  await panel.getByRole("button", { name: "Redo" }).click()
  await expect(title).toHaveValue("Workshop session")

  // More than was done here is not undone on the page behind.
  await page.keyboard.press(UNDO)
  await page.keyboard.press(UNDO)
  await expect(unit).toHaveValue("tonnes")
  await page.keyboard.press(REDO)

  const notes = panel.getByRole("region", {
    name: "Working notes *",
    exact: true,
  })

  const topic = (row: number) =>
    panel.getByLabel(`Working Topic, row ${row}`, { exact: true })

  await notes.getByRole("button", { name: "Add row" }).click()
  await topic(1).fill("One")
  await topic(2).fill("Two")
  await page.keyboard.press(SAVE)
  await expect(panel.getByText("✓ Saved")).toBeVisible()
  await notes.getByRole("button", { name: "Remove PAD-02" }).click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(notes.getByText("PAD-02")).toHaveCount(0)
  await page.keyboard.press(SAVE)
  await expect(panel.getByText("✓ Saved")).toBeVisible()
  await page.keyboard.press(UNDO)
  await expect(topic(2)).toHaveValue("Two")
  await expect(notes.getByText("PAD-03", { exact: true })).toBeVisible()
  await expect(panel.getByText("✓ Saved")).toBeVisible()
  await expect(panel.getByText(/^Not saved/)).toHaveCount(0)

  // Closing the panel gives the keys back to the page.
  await page.keyboard.press("Escape")
  await expect(panel).toHaveCount(0)
  await page.keyboard.press(UNDO)
  await expect(unit).not.toHaveValue("tonnes")
})

test("Ctrl+S saves an email draft, whose text keeps the browser's own undo", async ({
  page,
}) => {
  const { project, leader } = await makeReadyProject()

  await putOnPlan(project.workspace.id, "capstone_pro")
  await signIn(page, leader.email)
  await page.goto(`${project.path}/emails`)
  await page.getByRole("button", { name: "New email", exact: true }).click()

  const dialog = page.getByRole("dialog", { name: "New email" })

  await dialog.getByLabel("Template").click()
  await page.getByRole("option").first().click()
  await dialog.getByRole("button", { name: "Create" }).click()

  const subject = page.getByLabel("Subject")

  await subject.click()
  await page.keyboard.press("End")
  await page.keyboard.type(" again")
  await page.keyboard.press(SAVE)
  await expect(saved(page)).toBeVisible()
  await expect(subject).toHaveValue(/ again$/)
  await page.keyboard.press(UNDO)
  await expect(subject).not.toHaveValue(/ again$/)
  await expect(button(page, "Undo")).toHaveCount(0)
})
