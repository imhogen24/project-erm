import { controlPhaseRecords } from "@/scripts/db/seed-controls"
import { atKnust } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"

import {
  makeApprovedLine,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

const INDEX = "ISA-5.1 master instrument & control index"

const SHEETS = "P&ID sheets"

const CHANNELS = "PLC I/O sizing & spare capacity"

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

// A line whose P4 is approved, with every screen of P5 complete.
async function makeInstrumentedLine() {
  const made = await makeApprovedLine()
  const { project, leader } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  await withDatabase((database) =>
    fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: controlPhaseRecords(writer),
      },
      async () => leader.id
    )
  )

  return {
    ...made,
    screen: `${project.path}/tools/03E-P5.2`,
    phase: `${project.path}/phases/03E`,
    limits: `${project.path}/limits`,
  }
}

const row = (page: Page, table: string, id: string) =>
  page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByText(id, { exact: true }) })

const shown = (page: Page, name: string) =>
  page.locator("output").and(page.getByLabel(name, { exact: true }))

// Until the server holds what was typed.
const holds = (projectId: string, text: RegExp) =>
  expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(projectId, "03E-P5.2"))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("the lists are compared as they are typed, and the checks name what is missing", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { leader, project, screen, phase } = await makeInstrumentedLine()

  await signIn(page, leader.email)
  await page.goto(screen)
  await expect(shown(page, "Tags on a P&ID")).toHaveText("16 of 16")
  await expect(shown(page, "Named elsewhere, not in the index")).toHaveText(
    "None"
  )

  const outlet = row(page, INDEX, "INS-09")
  const tag = outlet.getByLabel("ISA Tag")

  await tag.fill("Probe")
  await expect(outlet).toContainText("Write the tag as letters, a hyphen")
  await expect(tag).toHaveAttribute("aria-invalid", "true")
  await tag.fill("TT-703")
  await expect(outlet).not.toContainText("Write the tag as letters")
  await expect(outlet.getByLabel("In P&ID?")).toHaveText("No")
  await expect(shown(page, "In the index, on no P&ID")).toHaveText("TT-703")
  await expect(shown(page, "On a P&ID, not in the index")).toHaveText("TT-702")

  const inputs = row(page, CHANNELS, "AI")

  await expect(inputs.getByLabel("Active Count")).toHaveText("10")
  await expect(inputs.getByLabel("Total I/O Spec")).toHaveText("12")
  await inputs.getByLabel("Channels").fill("10")
  await expect(inputs.getByLabel("I/O Gate")).toHaveText("Add Spare")
  await inputs.getByLabel("Channels").fill("16")
  await expect(inputs.getByLabel("I/O Gate")).toHaveText("Pass")
  await inputs.getByLabel("UPS Backup?").click()
  await page.getByRole("option", { name: "No", exact: true }).click()
  await expect(inputs.getByLabel("I/O Gate")).toHaveText("Add Spare")

  await row(page, SHEETS, "PID-02")
    .getByRole("button", { name: /Machines on this sheet/ })
    .click()
  await page.getByRole("checkbox", { name: /EQ-06/ }).click()
  await page.keyboard.press("Escape")
  await expect(shown(page, "Machines on no P&ID")).toHaveText("EQ-06")
  await holds(project.id, /"EQ-04, EQ-05, EQ-07/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-04")).toContainText(
    "On no P&ID: EQ-06."
  )
  await expect(row(page, "Checks", "CHK-05")).toContainText(
    "On no P&ID: TT-703. On a P&ID, not in the index: TT-702."
  )
  await expect(row(page, "Checks", "CHK-06")).toContainText(
    "No backup power: AI."
  )
})

test("a new sheet needs its drawing, and a picture on it is saved and opened again", async ({
  page,
}) => {
  test.setTimeout(150_000)

  const { leader, project, screen, phase } = await makeInstrumentedLine()

  // Without the browser's own picker the canvas asks through a file input, which a test
  // can answer in every version of Chromium.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  const uploaded = await standInForUploadThing(page, leader.id, project.id)
  const loadedScenes: string[] = []

  await page.route("**/api/files/**", (route) => {
    const url = new URL(route.request().url())
    const ref = url.searchParams.get("ref") ?? ""
    const id = ref.startsWith("file:") ? ref.slice(5) : ref
    const stored = uploaded.get(id)

    if (stored) {
      if (url.searchParams.get("content") === "1") {
        loadedScenes.push(stored.body.toString("utf8"))
      }

      return route.fulfill({
        contentType: stored.contentType,
        body: stored.body,
      })
    }

    return url.searchParams.get("content") === "1"
      ? route.fulfill({
          contentType: "application/json",
          body: '{"type":"excalidraw","version":2,"elements":[],"files":{}}',
        })
      : route.fulfill({ contentType: "image/png", body: PIXEL })
  })
  await signIn(page, leader.email)
  await page.goto(screen)
  await page.getByRole("button", { name: "Add row" }).nth(1).press("Enter")

  const sheet = row(page, SHEETS, "PID-03")

  await sheet.getByLabel("Title").fill("Utilities")
  await sheet.getByLabel("Instrument tags on this sheet").fill("PUMP")
  await expect(sheet).toContainText(
    "Not a tag: PUMP. Write tags such as PT-101, separated by commas."
  )
  await sheet.getByLabel("Instrument tags on this sheet").fill("hs-001")
  await expect(sheet).not.toContainText("Not a tag")
  await sheet.getByRole("button", { name: /Machines on this sheet/ }).click()
  await page.getByRole("checkbox", { name: /EQ-08/ }).click()
  await page.keyboard.press("Escape")
  await holds(project.id, /"machines":"EQ-08"/)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-04")).toContainText(
    "Not complete: PID-03."
  )

  await page.goto(screen)
  await sheet.getByRole("button", { name: /^Open canvas/ }).click()

  const dialog = page.getByRole("dialog")
  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })

  const box = (await canvas.boundingBox())!
  const chooser = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await chooser
  ).setFiles({ name: "pid.png", mimeType: "image/png", buffer: PIXEL })
  await page.mouse.click(box.x + 400, box.y + 250)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect
    .poll(
      async () =>
        JSON.stringify((await recordOf(project.id, "03E-P5.2"))?.payload).match(
          /"scene":"file:/g
        )?.length,
      { timeout: 15_000 }
    )
    .toBe(3)

  await page.reload()
  loadedScenes.length = 0
  await sheet.getByRole("button", { name: /^Edit/ }).click()
  await expect(canvas).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => loadedScenes.length).toBeGreaterThan(0)

  // SAFETY: Excalidraw serializes the scene as JSON with elements and files.
  const reloaded = JSON.parse(loadedScenes.at(-1)!) as {
    elements: { type?: string; isDeleted?: boolean; fileId?: string }[]
    files: Record<string, { mimeType?: string; dataURL?: string }>
  }

  const picture = reloaded.elements.find(
    (element) => element.type === "image" && !element.isDeleted
  )

  expect(picture?.fileId).toBeTruthy()
  expect(reloaded.files[picture!.fileId!]).toMatchObject({
    mimeType: "image/png",
  })

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-04")).toContainText("Passed")
})

test("the supervisor types nothing, comments on an instrument and sets the limit", async ({
  page,
}) => {
  test.setTimeout(120_000)

  const { supervisor, project, screen, phase, limits } =
    await makeInstrumentedLine()

  await signIn(page, supervisor.email)
  await page.goto(screen)
  await expect(shown(page, "Tags on a P&ID")).toHaveText("16 of 16")
  await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^(Remove|Open canvas|Edit)/ })
  ).toHaveCount(0)
  await expect(
    page.locator("main").getByRole("spinbutton").and(page.locator(":enabled"))
  ).toHaveCount(0)

  await page.getByRole("button", { name: "Comments on INS-08" }).click()

  const panel = page.getByRole("dialog")

  await panel.getByRole("textbox").fill("Check the range.")
  await panel.getByRole("button", { name: "Comment", exact: true }).click()
  await expect(panel.getByText("Check the range.")).toBeVisible()
  await page.keyboard.press("Escape")

  const record = await recordOf(project.id, "03E-P5.2")
  const pdf = await page.request.get(`/api/records/${record!.id}/pdf`)

  expect(pdf.ok()).toBe(true)
  expect(pdf.headers()["content-type"]).toContain("application/pdf")

  await page.goto(limits)

  const spare = page.getByRole("row").filter({ hasText: "Spare PLC channels" })

  await expect(spare).toContainText("CHK-06 Enough spare PLC channels")
  await spare
    .getByRole("button", { name: "Change spare PLC channels", exact: true })
    .click()

  const dialog = page.getByRole("dialog")

  await expect(
    dialog.getByRole("heading", {
      name: "Change spare PLC channels",
      exact: true,
    })
  ).toBeVisible()

  await dialog.getByLabel("Value (%)").fill("101")
  await dialog.getByLabel("Why").fill("Room to grow")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Enter a number from 1 to 100.")).toBeVisible()
  await dialog.getByLabel("Value (%)").fill("100")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(phase)
  await expect(row(page, "Checks", "CHK-06")).toContainText(
    "Not enough channels: AI."
  )
})

test("a row is removed and added with the keyboard, with a new ID", async ({
  page,
}) => {
  const { leader, screen } = await makeInstrumentedLine()

  await signIn(page, leader.email)
  await page.goto(screen)
  await page.getByRole("button", { name: /^Remove.*INS-16/ }).press("Enter")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .press("Enter")
  await expect(row(page, INDEX, "INS-16")).toHaveCount(0)
  await expect(
    page.getByRole("button", { name: /^Remove.*INS-15/ })
  ).toBeFocused()

  await page.getByRole("button", { name: "Add row" }).first().press("Enter")

  const added = row(page, INDEX, "INS-17")

  await expect(added.getByLabel("In P&ID?")).toHaveText("-")
  await expect(shown(page, "Tags on a P&ID")).toHaveText("15 of 15")
})

test("on a phone each row is a card and nothing scrolls sideways", async ({
  page,
}) => {
  const { leader, screen } = await makeInstrumentedLine()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto(screen)
    await expect(
      page.locator("main").getByText("INS-08", { exact: true }).first()
    ).toBeVisible()
    await expect(page.getByRole("columnheader").first()).toBeHidden()
    expect(await sidewaysScroll(page)).toBe(0)
  }
})
