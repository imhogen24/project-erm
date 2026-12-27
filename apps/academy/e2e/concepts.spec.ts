import {
  makeConceptPhase,
  recordOf,
  sidewaysScroll,
  signIn,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

// Each project is taken through its first phase before the test starts.
test.describe.configure({ timeout: 60_000 })

const PROCESS = "02B-P3a"

const FUNCTIONS = "02B-P3b"

const MATRIX = "02B-P4.1"

const ORGANS = "02B-P4.4-4.5"

const SCREENS = [PROCESS, FUNCTIONS, MATRIX, ORGANS]

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const table = (page: Page, name: string) => page.getByRole("table", { name })

const cell = (page: Page, tableName: string, name: string, row: number) =>
  table(page, tableName).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const check = (page: Page, id: string) =>
  table(page, "Checks").getByRole("row").filter({ hasText: id })

// "✓ Saved" may still be of the edit before, so this waits for the record.
const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Replaces what a text cell holds, straight in the cell.
async function type(page: Page, at: ReturnType<typeof cell>, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type(text)
}

const OPERANDS = "Transformation operands & operator mapping"

const STAGES = "Transformation process stages"

const MAIN = "Main & assisting functions"

const EVOKED = "Evoked functions"

test("a removed stage leaves the others, and is wrong on both screens until another is picked, with the keyboard alone", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROCESS))

  const objective = page.getByRole("textbox", { name: "Primary Objective" })

  await expect(objective).toHaveValue(/>=150 kg\/hr/)
  await expect(objective).not.toBeEditable()
  // It is read whole.
  expect(
    await objective.evaluate(
      (element) => element.scrollWidth - element.clientWidth
    )
  ).toBeLessThanOrEqual(0)

  // A stage is never offered to itself.
  await cell(page, STAGES, "Next SID", 1).press("Enter")
  await expect(
    page.getByRole("option", { name: "SID-02: Abrasive Peel & Rinse" })
  ).toBeVisible()
  await expect(page.getByRole("option", { name: /^SID-01/ })).toHaveCount(0)
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Remove SID-03" }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .press("Enter")
  await expect(
    page.getByRole("button", { name: "Remove SID-04" })
  ).toBeFocused()

  const gone = page.getByText("SID-03 is not one of the options")

  await expect(gone).toHaveCount(2)
  await expect(page.getByText("SID-07", { exact: true }).first()).toBeVisible()

  await cell(page, STAGES, "Next SID", 2).press("Enter")
  await page
    .getByRole("option", { name: "SID-04: Transfer to Grater Hopper" })
    .press("Enter")
  await expect(gone).toHaveCount(1)
  await expect(cell(page, STAGES, "Next SID", 2)).toBeFocused()

  // Every other pick is as it was, on the page and in the record.
  const previous = ["-", "SID-01", "SID-03", "SID-04", "SID-05", "SID-06"]

  for (const [index, pick] of previous.entries()) {
    await expect(cell(page, STAGES, "Prev SID", index + 1)).toHaveText(pick)
  }

  // Only Prev SID of SID-04 still names it.
  await expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(project.id, PROCESS))?.payload).match(
          /"SID-03"/g
        )?.length,
      { timeout: 15_000 }
    )
    .toBe(1)
  expect((await recordOf(project.id, PROCESS))?.payload.stages).toMatchObject(
    previous.map((pick) => ({ previous: pick }))
  )

  await page.goto(toolOf(project, FUNCTIONS))
  await expect(gone).toHaveCount(2)
  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.2")).toContainText("Not ready: FID-05, FID-14.")
})

test("an operand without its surroundings says so, and fails its check", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROCESS))

  const wrong = page.getByText(
    "Fill in the environment, the information system or both."
  )

  await type(page, cell(page, OPERANDS, "Information System (IS)", 2), "")
  await expect(wrong).toHaveCount(0)
  await type(page, cell(page, OPERANDS, "Active Environment (AEnv)", 2), "")
  await expect(wrong).toBeVisible()
  await expect(
    cell(page, OPERANDS, "Active Environment (AEnv)", 2)
  ).toHaveAttribute("aria-invalid", "true")
  await expect
    .poll(async () => {
      const record = await recordOf(project.id, PROCESS)

      return JSON.stringify(record?.payload)
    })
    .not.toContain("220V supply")

  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.1")).toContainText(
    "Not mapped yet: Energy (E)."
  )
  await expect(check(page, "G-2.2")).toContainText("Passed")
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  await page.goto(toolOf(project, PROCESS))
  await expect(wrong).toBeVisible()
  await type(page, cell(page, OPERANDS, "Information System (IS)", 2), "Meter")
  await expect(wrong).toHaveCount(0)
})

test("a stage just saved can be linked, and the function structure follows the typing", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, PROCESS))
  await table(page, STAGES).getByRole("button", { name: "Add row" }).click()
  await cell(page, STAGES, "Process Stage Name", 8).focus()
  await page.keyboard.type("Press Mash")
  await keeps(project.id, PROCESS, /"SID-08".*Press Mash|Press Mash.*"SID-08"/)

  await page.goto(toolOf(project, FUNCTIONS))
  await expect(total(page, "Main functions")).toHaveText("14")
  await expect(total(page, "Evoked functions")).toHaveText("6")
  await expect(total(page, "Total")).toHaveText("20")
  await cell(page, MAIN, "Linked SID", 1).click()
  await page.getByRole("checkbox", { name: "SID-08: Press Mash" }).click()
  await page.keyboard.press("Escape")

  await expect(cell(page, MAIN, "Evoked Ref", 3)).toHaveText("-")
  await cell(page, EVOKED, "Parent FID", 5).click()
  await page
    .getByRole("checkbox", { name: "FID-03: Abrade Outer Cortex" })
    .click()
  await page.keyboard.press("Escape")
  await expect(cell(page, MAIN, "Evoked Ref", 3)).toHaveText("EFID-05")

  // Status is worked out in the same row as Verb + Noun.
  await expect(cell(page, EVOKED, "Status", 1)).toHaveValue("Mapped")
  await expect(cell(page, EVOKED, "Verb + Noun", 1)).toHaveText("OK")
  await type(page, cell(page, EVOKED, "Unit", 1), "")
  await expect(cell(page, EVOKED, "Status", 1)).toHaveValue("Open")
  await expect(cell(page, EVOKED, "Verb + Noun", 1)).toHaveText("OK")
  await page.keyboard.type("mm")

  const wrong = page.getByText("Start with a verb, then a noun")

  await type(page, cell(page, MAIN, "Function Name (Verb + Noun)", 4), "Tubers")
  await expect(cell(page, MAIN, "Verb + Noun", 4)).toHaveText(
    "Add a verb and a noun"
  )
  await expect(wrong).toBeVisible()
  await keeps(project.id, FUNCTIONS, /"name":"Tubers"/)
  await keeps(project.id, FUNCTIONS, /SID-01, SID-08/)
  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.2")).toContainText("Not ready: FID-04.")

  await page.goto(toolOf(project, FUNCTIONS))
  await type(
    page,
    cell(page, MAIN, "Function Name (Verb + Noun)", 4),
    "Peel Tubers"
  )
  await expect(wrong).toHaveCount(0)
})

test("the weights and the options follow the typing, and the draft is kept", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, MATRIX))
  await expect(total(page, "Total weight")).toHaveText("100.0%")
  await expect(
    page.getByText("Functions not in any row").locator("..")
  ).toContainText("FID-01: Contain Raw Tubers")

  const NAME = "Morphological matrix"
  const wrong = page.getByText("The weights total 98.0%.")

  await cell(page, NAME, "Weight (Wtf)", 8).fill("5")
  await expect(total(page, "Total weight")).toHaveText("98.0%")
  await expect(wrong).toBeVisible()
  await keeps(project.id, MATRIX, /"weight":5[,}]/)

  const row = table(page, NAME).getByRole("row").nth(3)

  const remove = (letter: string) =>
    row.getByRole("button", { name: `Remove option ${letter}` })

  // Four, then five, then two, with the keyboard alone.
  await row.getByRole("button", { name: "Add option" }).press("Enter")
  await expect(row.getByText("Option E needs a solution")).toBeVisible()
  await row.getByLabel("Solution, option E").focus()
  await page.keyboard.type("Belt")
  await expect(row.getByText("Option E needs a solution")).toHaveCount(0)
  await keeps(project.id, MATRIX, /"solution":"Belt"/)

  for (const letter of ["E", "D", "C"]) {
    await remove(letter).press("Enter")
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove", exact: true })
      .press("Enter")
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    // On to the last one that is left.
    await expect(
      remove(String.fromCharCode(letter.charCodeAt(0) - 1))
    ).toBeFocused()
  }

  await expect(cell(page, NAME, "Coverage", 3)).toHaveText("Add options")
  await expect(row.getByText("Add at least 3 options.")).toBeVisible()
  await expect
    .poll(async () =>
      JSON.stringify((await recordOf(project.id, MATRIX))?.payload)
    )
    .not.toContain("Pneumatic")

  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.3")).toContainText(
    "The weights total 98.0%. Add options: MR-03."
  )

  await page.goto(toolOf(project, MATRIX))
  await cell(page, NAME, "Weight (Wtf)", 8).fill("7")
  await expect(wrong).toHaveCount(0)
  await cell(page, NAME, "Function ID", 1).click()
  await page.getByRole("checkbox", { name: /^FID-06:/ }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByText("FID-06 is already in another row.")).toHaveCount(
    2
  )
})

test("an organ is frozen or named, and one function out of it is listed", async ({
  page,
}) => {
  const { project, leader } = await makeConceptPhase()
  const NAME = "Function-ranged organ structure"

  await signIn(page, leader.email)
  await page.goto(toolOf(project, ORGANS))
  await expect(total(page, "Organ groups")).toHaveText("8")
  await expect(total(page, "Frozen")).toHaveText("8 of 8")

  const left = page.getByText("Functions not in any organ").locator("..")

  await expect(left).toContainText("None")
  await cell(page, NAME, "Assigned FIDs / EFIDs", 7).click()
  await page.getByRole("checkbox", { name: /^EFID-04:/ }).click()
  await page.keyboard.press("Escape")
  await expect(left).toContainText("EFID-04: Tension Drive Belts")

  await cell(page, NAME, "Frozen?", 5).click()
  await page.getByRole("option", { name: "No", exact: true }).click()
  await expect(total(page, "Frozen")).toHaveText("7 of 8")
  await keeps(project.id, ORGANS, /"frozen":"No"/)
  await page.goto(`${project.path}/phases/02B`)
  await expect(check(page, "G-2.6")).toContainText("Not frozen: ORG-05.")
})

test("a drawing is made on each of the four canvases, saved and opened again", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { project, leader } = await makeConceptPhase()

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)

  for (const [toolId, label, key] of [
    [PROCESS, "Transformation process diagram", "processDiagram"],
    [FUNCTIONS, "Function structure block diagram", "blockDiagram"],
    [ORGANS, "Spatial & topological arrangement sketch", "arrangementSketch"],
    [
      ORGANS,
      "Final function-ranged organ structure schematic",
      "organSchematic",
    ],
  ] as const) {
    const drawing = async () =>
      JSON.stringify((await recordOf(project.id, toolId))?.payload[key])

    const before = await drawing()

    await page.goto(toolOf(project, toolId))
    await page.getByRole("button", { name: `Edit ${label}` }).click()

    const canvas = page.getByRole("dialog").locator("canvas.interactive")

    await expect(canvas).toBeVisible({ timeout: 30_000 })
    await page
      .getByRole("dialog")
      .getByTitle(/^Rectangle/)
      .click()

    const box = (await canvas.boundingBox())!

    await page.mouse.move(box.x + 200, box.y + 200)
    await page.mouse.down()
    await page.mouse.move(box.x + 320, box.y + 280, { steps: 5 })
    await page.mouse.up()
    await page.getByRole("button", { name: "Save and close" }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(drawing, { timeout: 15_000 }).not.toBe(before)

    // What the app reads back from the storage.
    await page.route("**/api/files/**", (route) =>
      route.request().url().includes("content=1")
        ? route.fulfill({
            json: { type: "excalidraw", elements: [], appState: {}, files: {} },
          })
        : route.fulfill({ contentType: "image/png", body: PIXEL })
    )
    await page.reload()
    await page.getByRole("button", { name: `Edit ${label}` }).click()
    await expect(canvas).toBeVisible({ timeout: 30_000 })
    await page.unroute("**/api/files/**")
  }
})

test("the supervisor reads and comments, with nothing to type in", async ({
  page,
}) => {
  const { project, supervisor } = await makeConceptPhase()

  await signIn(page, supervisor.email)

  for (const toolId of SCREENS) {
    await page.goto(toolOf(project, toolId))

    const sheet = page.getByRole("table").first()

    await expect(sheet).toBeVisible()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Add option" })).toHaveCount(
      0
    )
    expect(
      await sheet
        .locator(
          "input:enabled:not([readonly]), textarea:enabled:not([readonly]), button.select-trigger:enabled"
        )
        .count()
    ).toBe(0)
  }

  await page.getByLabel("Add a comment").fill("Where is the E-Stop?")
  await page.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(page.getByText("Where is the E-Stop?")).toBeVisible()
})

test("on a phone each row is a card, in light and dark", async ({ page }) => {
  const { project, leader } = await makeConceptPhase()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of SCREENS) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
