import { getTool } from "@imhogen/engine/tools/registry"

import { tableOf } from "@/lib/gate"
import {
  FUNCTION_STRUCTURE,
  MORPH_MATRIX,
  ORGANS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { sendablePayload } from "@/server/ai-check/decide-screen"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  joinAs,
  makePerson,
  putPhaseIn,
  putOnPlan,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { makeSuggestedSolutions } from "./support/screen-ai"
import { expect, test, type Page } from "./support/test"

// The app under test has no key, so its practice helper answers: "Practice way to" and
// the row's name for each row of the matrix with fewer than three options.

test.describe.configure({ timeout: 90_000 })

const anyBox = (page: Page) =>
  page.getByRole("region", { name: /^AI suggestions, / })

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

const entry = (page: Page, name: string) =>
  anyBox(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })

const button = (page: Page, name: string, does: string) =>
  entry(page, name).getByRole("button", { name: new RegExp(`^${does}: `) })

const checkButton = (page: Page) =>
  page.getByRole("button", { name: "Check with AI" })

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Check with AI" })

const check = (page: Page) =>
  dialog(page).getByRole("button", { name: "Check", exact: true })

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const rowOf = (page: Page, name: string, id: string) =>
  table(page, name).getByRole("row").filter({ hasText: id })

async function removeOption(page: Page, cell: string, letter: string) {
  await page
    .locator(cell)
    .getByRole("button", { name: `Remove option ${letter}` })
    .click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click()
}

// Whether a title is on screen, and not under the bar pinned to the top of a wide one.
const isUncovered = (page: Page, title: string) =>
  page
    .getByRole("heading", { name: title, exact: true })
    .evaluate((heading) => {
      const { left, top, height } = heading.getBoundingClientRect()

      return document.elementFromPoint(left + 20, top + height / 2) === heading
    })

const savedText = async (projectId: string, toolId: string) =>
  JSON.stringify((await recordOf(projectId, toolId))?.payload)

test("who sees the suggestions and the button, and on which screens", async ({
  page,
}) => {
  const { project, leader, supervisor } = await makeSuggestedSolutions()

  const observer = await makePerson("Yaw Mensah", { persona: "lecturer" })

  await joinAs(project.id, observer.id, "Observer")

  const open = (toolId: string) => page.goto(`${project.path}/tools/${toolId}`)

  await signIn(page, leader.email)

  for (const toolId of [FUNCTION_STRUCTURE, MORPH_MATRIX]) {
    await open(toolId)
    await expect(box(page, 3)).toBeVisible()
    await expect(checkButton(page)).toBeVisible()
  }

  for (const toolId of [TRANSFORMATION, ORGANS]) {
    await open(toolId)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(checkButton(page)).toHaveCount(0)
    await expect(anyBox(page)).toHaveCount(0)
  }

  // What waits stays when the plan ends, but nobody can ask for more.
  for (const plan of ["academy_free", "capstone_pro"] as const) {
    await putOnPlan(project.workspace.id, plan)
    await open(MORPH_MATRIX)
    await expect(box(page, 3)).toBeVisible()
    await expect(checkButton(page)).toHaveCount(0)
  }

  await putOnPlan(project.workspace.id, "studio_ai")
  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await open(MORPH_MATRIX)
  await expect(box(page, 3)).toBeVisible()
  await expect(box(page, 3).getByRole("button")).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)

  await page.context().clearCookies()
  await signIn(page, observer.email)
  await open(MORPH_MATRIX)
  await expect(table(page, "Morphological matrix")).toBeVisible()
  await expect(anyBox(page)).toHaveCount(0)
  await expect(checkButton(page)).toHaveCount(0)
})

test("Function Structure: a new row, a new name and a note", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${FUNCTION_STRUCTURE}`)

  await expect(entry(page, "Not a function")).toContainText("Was: Grater Drum")
  await expect(entry(page, "Missing number")).toContainText("“Instant”")

  const addition = entry(page, "Missing evoked function")

  await expect(addition).not.toContainText("Was:")

  for (const [label, value] of [
    ["Evoked Function (Verb + Noun)", "Dampen Frame Vibration"],
    ["Parent FID", "FID-13, FID-14"],
    ["Category", "Ergonomics"],
    ["Design Parameter", "Noise / Vib"],
    ["Unit", "Not given"],
    ["Target", "Not given"],
    ["Mitigation / Organ Need", "Rubber pads under the frame"],
    ["From the sheet", "“SHS 304 Frame”"],
  ] as const) {
    await expect(
      addition.locator("dl > div").filter({
        has: page.locator("dt").getByText(label, { exact: true }),
      })
    ).toContainText(value)
  }

  // The place puts the focus there, on a phone and on a wide screen.
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 812 })
    expect(await sidewaysScroll(page)).toBe(0)
    await entry(page, "Not a function")
      .getByRole("button", {
        name: "FID-08, Function Name (Verb + Noun)",
        exact: true,
      })
      .click()
    await expect(page.locator("#functions-7-name")).toBeFocused()
    await expect(page.locator("#functions-7-name")).toBeInViewport()
    await addition
      .getByRole("button", { name: "Evoked functions", exact: true })
      .click()
    await expect(table(page, "Evoked functions")).toBeFocused()
    // Its title too: on a phone the table is taller than the screen.
    await expect.poll(() => isUncovered(page, "Evoked functions *")).toBe(true)
  }

  // With the keyboard: the focus goes to the next one, and to the button after the last.
  await button(page, "Not a function", "Accept").press("Enter")
  await expect(box(page, 2)).toBeVisible()
  await expect(page.locator("#functions-7-name")).toHaveValue(
    "Shear Cassava Flesh"
  )
  await expect(
    page.getByRole("heading", { name: "Missing number", exact: true })
  ).toBeFocused()

  await button(page, "Missing evoked function", "Accept").press("Enter")
  await expect(box(page, 1)).toBeVisible()
  await expect(rowOf(page, "Evoked functions", "EFID-06")).toBeVisible()
  await expect(page.locator("#evokedFunctions-5-name")).toHaveValue(
    "Dampen Frame Vibration"
  )
  await expect(page.locator("#evokedFunctions-5-unit")).toHaveValue("")
  await expect(page.locator("#evokedFunctions-5-target")).toHaveValue("")

  for (const id of ["FID-13", "FID-14"]) {
    await expect(
      table(page, "Main & assisting functions")
        .getByRole("row")
        .filter({ has: page.getByText(id, { exact: true }) })
    ).toContainText("EFID-06")
  }

  await button(page, "Missing number", "Dismiss").press("Enter")
  await expect(anyBox(page)).toHaveCount(0)
  await expect(checkButton(page)).toBeFocused()

  // Nothing but the two that were accepted changed.
  const { payload } = (await recordOf(project.id, FUNCTION_STRUCTURE))!

  expect(tableOf(payload, "functions")[10]).toMatchObject({ target: "Instant" })
})

test("Morph Matrix: a new option follows what is typed, and typing goes on after it", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  const addition = entry(page, "Another way")
  const accept = button(page, "Another way", "Accept")
  const reject = button(page, "Another way", "Reject")
  const name = page.locator("#matrix-2-name")
  const options = page.locator("#matrix-2-options")
  const optionB = page.locator("#matrix-2-options-1-solution")

  await expect(addition).toContainText(
    "Option C: Hinged tray that is tipped by hand"
  )

  await page.setViewportSize({ width: 375, height: 812 })
  expect(await sidewaysScroll(page)).toBe(0)
  await addition
    .getByRole("button", { name: "MR-03, Options", exact: true })
    .click()
  await expect(
    options.getByRole("button", { name: "Add option" })
  ).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 800 })

  await name.fill("Move Peeled Tubers")
  await expect(addition).toContainText("This row was changed since.")
  await expect(accept).toHaveCount(0)
  await expect(reject).toBeVisible()
  await name.fill("Transfer Peeled Tubers")
  await expect(accept).toBeVisible()

  await options.getByRole("button", { name: "Add option" }).click()
  await page
    .locator("#matrix-2-options-2-solution")
    .fill("hinged tray that is  tipped by hand.")
  await expect(addition).toContainText("This is there already.")
  await expect(accept).toHaveCount(0)
  await removeOption(page, "#matrix-2-options", "C")
  await expect(accept).toBeVisible()

  // The letter is the one it would get now.
  await optionB.fill("")
  await expect(addition).toContainText("Option B: Hinged tray")
  await accept.click()
  await expect(box(page, 2)).toBeVisible()
  await expect(optionB).toHaveValue("Hinged tray that is tipped by hand")
  await expect(page.locator("#matrix-2-options-2-solution")).toHaveCount(0)

  await options.getByRole("button", { name: "Add option" }).click()
  await page
    .locator("#matrix-2-options-2-solution")
    .fill("Manual Scoop Transfer")
  await expect(rowOf(page, "Morphological matrix", "MR-03")).toContainText(
    "3 or more"
  )
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Manual Scoop Transfer")

  // Notes: one goes with its text, the other stays though a letter moves.
  await page
    .locator("#matrix-6-options-3-solution")
    .fill("Mechanical Interlock Switch")
  await expect(entry(page, "Does not do this function")).toHaveCount(0)
  await expect(entry(page, "Same way twice")).toContainText(
    "MR-06, Options A and D"
  )
  await removeOption(page, "#matrix-5-options", "B")
  await expect(entry(page, "Same way twice")).toContainText(
    "MR-06, Options A and C"
  )
})

test("Morph Matrix: option C is there at once, and Coverage follows", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  const row = rowOf(page, "Morphological matrix", "MR-03")

  await expect(row).not.toContainText("3 or more")

  // What was just typed is saved first, and is still there afterwards.
  await page.locator("#matrix-0-name").fill("Tumble & Abrade Tubers")
  await button(page, "Another way", "Accept").click()
  await expect(page.locator("#matrix-2-options-2-solution")).toHaveValue(
    "Hinged tray that is tipped by hand"
  )
  await expect(row).toContainText("3 or more")
  await expect(page.locator("#matrix-0-name")).toHaveValue(
    "Tumble & Abrade Tubers"
  )

  await page.locator("#matrix-1-name").fill("Rinse & Sort Tubers")
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Rinse & Sort Tubers")
})

test("nothing can be typed while one is accepted, so nothing typed is lost", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)

  for (const { toolId, name, cell, filled } of [
    {
      toolId: MORPH_MATRIX,
      name: "Another way",
      cell: "#matrix-1-name",
      filled: "#matrix-2-options-2-solution",
    },
    {
      toolId: FUNCTION_STRUCTURE,
      name: "Not a function",
      cell: "#functions-1-name",
      filled: "#functions-7-name",
    },
  ]) {
    const path = `${project.path}/tools/${toolId}`

    await page.goto(path)

    const typedIn = page.locator(cell)
    const was = await typedIn.inputValue()
    let answer = () => {}

    const isHeld = new Promise<void>((resolve) => {
      answer = resolve
    })

    const route = `**${path}`

    await page.route(route, async (request) => {
      if (request.request().method() === "POST") {
        await isHeld
      }

      await request.continue()
    })
    await button(page, name, "Accept").click()
    await expect(button(page, name, "Accept")).toHaveText("Accepting…")

    await typedIn.click({ force: true })
    await page.keyboard.type("Lost")
    await expect(typedIn).not.toBeFocused()
    await expect(typedIn).toHaveValue(was)

    answer()
    await expect(box(page, 2)).toBeVisible()
    await expect(page.locator(filled)).not.toHaveValue("Grater Drum")
    await page.unroute(route)

    // Once it is done, typing goes on and is saved.
    await typedIn.click()
    await typedIn.fill("Typed Afterwards")
    await expect
      .poll(() => savedText(project.id, toolId), { timeout: 15_000 })
      .toContain("Typed Afterwards")
  }
})

test("a sheet that closes and opens again goes on from what was saved", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  const first = page.locator("#matrix-0-name")
  const second = page.locator("#matrix-1-name")

  // A comment draws the page again without loading it.
  const comment = async (body: string) => {
    await page.getByLabel("Add a comment").fill(body)
    await page.getByRole("button", { name: "Comment", exact: true }).click()
    await expect(
      page.getByRole("article").filter({ hasText: body })
    ).toBeVisible()
  }

  await first.fill("Tumble All Tubers")
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Tumble All Tubers")

  await putPhaseIn(project.id, "in_review", "02B")
  await comment("Sent to the supervisor.")
  await expect(checkButton(page)).toHaveCount(0)
  await expect(first).not.toBeEditable()

  await putPhaseIn(project.id, "open", "02B")
  await comment("It came back.")
  await expect(checkButton(page)).toBeVisible()
  await expect(first).toBeEditable()
  await expect(first).toHaveValue("Tumble All Tubers")

  await second.fill("Rinse All Tubers")
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Rinse All Tubers")
  expect(await savedText(project.id, MORPH_MATRIX)).toContain(
    "Tumble All Tubers"
  )
})

// A teammate saves the matrix while the page of the student stays open: option B of
// MR-03 is empty then, and the first row has another name.
async function saveAsTeammate(projectId: string) {
  const teammate = await makePerson("Kofi Teammate")

  await joinAs(projectId, teammate.id, "TE")

  const record = (await recordOf(projectId, MORPH_MATRIX))!

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, teammate),
      input: {
        projectId,
        toolId: MORPH_MATRIX,
        expectedUpdatedAt: record.updatedAt,
        values: {
          ...sendablePayload(getTool(MORPH_MATRIX)!, record.payload),
          matrix: tableOf(record.payload, "matrix").map((row, at) =>
            at === 0
              ? { ...row, name: "Kofi Tumbles Tubers" }
              : at === 2
                ? {
                    ...row,
                    options: tableOf(row, "options").map((option, letter) =>
                      letter === 1 ? { ...option, solution: "" } : option
                    ),
                  }
                : row
          ),
        },
      },
    })
  )
}

test("the box takes over what a teammate saved together with the sheet", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  const addition = entry(page, "Another way")

  await expect(addition).toContainText("Option C: Hinged tray")

  // What was typed and saved here is older than the teammate's.
  await page.locator("#matrix-1-name").fill("Rinse All Tubers")
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Rinse All Tubers")
  await expect(page.getByText("✓ Saved").first()).toBeVisible()

  await saveAsTeammate(project.id)
  await button(page, "Same way twice", "Dismiss").click()

  await expect(page.locator("#matrix-0-name")).toHaveValue(
    "Kofi Tumbles Tubers"
  )
  await expect(addition).toContainText("Option B: Hinged tray")

  await button(page, "Another way", "Accept").click()
  await expect(addition).toHaveCount(0)
  await expect(page.locator("#matrix-2-options-1-solution")).toHaveValue(
    "Hinged tray that is tipped by hand"
  )

  await page.locator("#matrix-1-name").fill("Typed After Kofi")
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX), { timeout: 15_000 })
    .toContain("Typed After Kofi")
  expect(await savedText(project.id, MORPH_MATRIX)).toContain(
    "Kofi Tumbles Tubers"
  )
})

test("what is typed as a teammate's text arrives never replaces it", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()
  const path = `${project.path}/tools/${MORPH_MATRIX}`

  await signIn(page, leader.email)
  await page.goto(path)

  let answer = () => {}

  const isHeld = new Promise<void>((resolve) => {
    answer = resolve
  })

  let asked = () => {}

  const isAsked = new Promise<void>((resolve) => {
    asked = resolve
  })

  await page.route(`**${path}`, async (route) => {
    if (route.request().method() === "POST") {
      asked()
      await isHeld
    }

    await route.continue()
  })

  await button(page, "Same way twice", "Dismiss").click()
  await isAsked
  await saveAsTeammate(project.id)

  // The page is read again right after the answer, before this is saved.
  await page.locator("#matrix-1-name").fill("Typed Too Late")
  answer()

  await expect(
    page.getByText("Someone else saved this record. Reload", { exact: false })
  ).toBeVisible({ timeout: 15_000 })
  await expect(page.locator("#matrix-1-name")).toHaveValue("Typed Too Late")

  const saved = await savedText(project.id, MORPH_MATRIX)

  expect(saved).toContain("Kofi Tumbles Tubers")
  expect(saved).not.toContain("Typed Too Late")
})

test("a suggestion on a row that was just added can be accepted at once", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  const names = page.locator('[id^="matrix-"][id$="-name"]')

  await expect(names.first()).toBeVisible()

  const added = page.locator(`#matrix-${await names.count()}-name`)

  await page.getByRole("button", { name: "Add row" }).click()
  await added.fill("Wash the Grater")
  // Nothing is typed after this, and no save has run yet.
  await checkButton(page).click()
  await check(page).click()

  const suggestion = anyBox(page)
    .getByRole("listitem")
    .filter({ hasText: "Practice way to Wash the Grater" })

  await expect(suggestion).toBeVisible()
  await expect(suggestion).not.toContainText("This row was removed.")
  await suggestion.getByRole("button", { name: /^Accept: / }).click()
  await expect(suggestion).toHaveCount(0)
  await expect
    .poll(() => savedText(project.id, MORPH_MATRIX))
    .toContain("Practice way to Wash the Grater")
})

test("somebody else decided it first: it says so and offers Reload", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)
  await expect(box(page, 3)).toBeVisible()

  const other = await page.context().newPage()

  await other.goto(`${project.path}/tools/${MORPH_MATRIX}`)
  await button(other, "Another way", "Reject").click()
  await expect(box(other, 2)).toBeVisible()
  await other.close()

  await button(page, "Another way", "Accept").click()

  const reload = entry(page, "Another way").getByRole("button", {
    name: "Reload",
  })

  await expect(entry(page, "Another way").getByRole("alert")).toHaveText(
    "Someone already decided this suggestion."
  )
  await expect(reload).toBeFocused()
  await reload.click()
  await expect(box(page, 2)).toBeVisible()
  expect(await savedText(project.id, MORPH_MATRIX)).not.toContain("Hinged tray")
})

test("Check with AI, with the keyboard and the practice helper", async ({
  page,
}) => {
  const { project, leader } = await makeSuggestedSolutions()

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${MORPH_MATRIX}`)

  for (const [name, does] of [
    ["Another way", "Reject"],
    ["Same way twice", "Dismiss"],
    ["Does not do this function", "Dismiss"],
  ] as const) {
    await button(page, name, does).click()
    await expect(entry(page, name)).toHaveCount(0)
  }

  await checkButton(page).press("Enter")
  await expect(dialog(page)).toBeVisible()
  await check(page).press("Enter")
  await expect(dialog(page)).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: "AI suggestions, 1", exact: true })
  ).toBeFocused()
  await expect(entry(page, "Another way")).toContainText(
    "Option C: Practice way to Transfer Peeled Tubers"
  )

  await button(page, "Another way", "Reject").click()
  await expect(anyBox(page)).toHaveCount(0)
  await checkButton(page).click()
  await check(page).click()
  await expect(dialog(page).getByRole("status")).toHaveText(
    "Nothing to point out."
  )
  await expect(check(page)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(checkButton(page)).toBeFocused()
})
