import { files } from "@/db/schema"
import { PARITY_INDEX, PORTFOLIO_LOCK, toolIdOf } from "@/lib/tool-id"
import { sampleHours } from "@/scripts/db/lock-answers"
import { seedThesisReview } from "@/scripts/db/seed-thesis-review"
import { CHAPTER_IDS, shortChapters } from "@/scripts/db/short-chapters"
import { saveScreen } from "@/server/phases/save-screen"

import { makeClosingProject } from "./support/closing"
import { settleClosingFee } from "./support/closing-fee"
import {
  asPerson,
  recordOf,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Locator, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

test.describe.configure({ timeout: 180_000 })

// A step that cannot be done fails soon, and not at the end of the time.
test.use({ actionTimeout: 15_000 })

const HOURS = "Hours and lessons learned"

const CHECKLIST = "Closing checklist"

const table = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true })

const rowOf = (page: Page, name: string, text: string) =>
  table(page, name).getByRole("row").filter({ hasText: text })

const cell = (page: Page, name: string, row: number) =>
  table(page, HOURS).getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const dialog = (page: Page) => page.getByRole("dialog")

async function type(page: Page, at: Locator, text: string) {
  await at.focus()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")

  if (text !== "") {
    await page.keyboard.type(text)
  }
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

// Filled like Cassava Peeler Ready to Close: P7.3 complete, six chapters approved, four
// that wait, and two open points.
async function makeReadyToClose() {
  const made = await makeClosingProject()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    const team = asPerson(database, leader)

    const [slides] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: `cassava-peeler-defence--${projectId.replaceAll("-", "")}.pdf`,
        name: "cassava-peeler-defence.pdf",
        size: 2048,
        contentType: "application/pdf",
        uploadedBy: leader.id,
        projectId,
      })
      .returning({ id: files.id })

    await saveScreen({
      ctx: team,
      input: {
        projectId,
        toolId: PORTFOLIO_LOCK,
        values: { slides: `file:${slides!.id}`, hours: sampleHours },
      },
    })

    const writer = { ...leader, details: undefined }

    for (const { toolId, values } of shortChapters(writer, "A peeler")) {
      await saveScreen({ ctx: team, input: { projectId, toolId, values } })
    }

    await seedThesisReview(projectId, {
      team,
      lecturer: asPerson(database, supervisor),
      reviewed: CHAPTER_IDS.map((id, index) => ({
        toolId: toolIdOf("02G", id),
        handedOver: 4,
        ...(index < 6 && { approved: 3 }),
      })),
    })
  })

  return made
}

test("the last phase goes from its open points to a shared portfolio", async ({
  page,
  browser,
}) => {
  const { project, leader, supervisor } = await makeReadyToClose()
  const lock = `${project.path}/tools/${PORTFOLIO_LOCK}`
  const phase = `${project.path}/phases/02G`

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)
  await page.goto(lock)
  await expect(
    page.getByRole("heading", { name: "P7.3 Portfolio & Vault Lock" })
  ).toBeVisible({ timeout: 30_000 })

  // The hours of the sheet.
  await expect(cell(page, "Variance (Hrs)", 4)).toHaveValue("+3")
  await expect(cell(page, "Variance (%)", 4)).toHaveValue("+18.8%")
  await expect(rowOf(page, HOURS, "P5 Parts list")).toContainText(
    "CATK4, with P4: 44 h"
  )
  await expect(total(page, "Estimated hours")).toHaveText("94")
  await expect(total(page, "Actual hours")).toHaveText("100.5")
  await expect(total(page, "Variance")).toHaveText("+6.5 h")
  await expect(total(page, "Variance (%)")).toHaveText("+6.9%")
  await expect(total(page, "Estimate")).toHaveText("Within 15%")

  // An effort that needs a look, then a wrong and a missing number.
  const sixth = cell(page, "Actual Hrs", 6)
  const wrong = page.getByText("Enter a number above 0.")

  await type(page, sixth, "40")
  await expect(total(page, "Estimate")).toHaveText(
    "Over 15%: review the effort"
  )
  await type(page, sixth, "0")
  await expect(wrong).toBeVisible()
  await type(page, sixth, "")
  await expect(wrong).toHaveCount(0)
  await expect(total(page, "Estimate")).toHaveText("-")

  // No slides, with the keyboard, which goes on to Upload.
  await expect(rowOf(page, CHECKLIST, "ARC-03")).toContainText(
    "At final approval"
  )
  await button(page, "Remove the file").press("Enter")
  await expect(button(page, "Upload")).toBeFocused()
  await expect(rowOf(page, CHECKLIST, "ARC-03")).toContainText("Open")
  await expect
    .poll(async () => {
      const payload = (await recordOf(project.id, PORTFOLIO_LOCK))?.payload

      return JSON.stringify(payload)
    })
    .not.toContain("file:")

  await page.goto(phase)
  await expect(rowOf(page, "Checks", "G-7.4")).toContainText(
    "Not complete: P6."
  )
  await expect(button(page, "Submit for review")).toBeDisabled()

  await page.goto(lock)

  const upload = page.locator('input[type="file"]')

  await upload.setInputFiles({
    name: "slides.pptx",
    mimeType: "application/vnd.ms-powerpoint",
    buffer: Buffer.from("no pdf"),
  })
  await expect(page.getByText("Upload a PDF file.")).toBeVisible()
  await upload.setInputFiles({
    name: "slides.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  })
  await expect(
    page.getByRole("link", { name: "Open slides.pdf" })
  ).toBeVisible()
  await expect(page.getByText("Upload a PDF file.")).toHaveCount(0)
  await type(page, sixth, "21")
  await expect(total(page, "Estimate")).toHaveText("Within 15%")
  await keeps(project.id, PORTFOLIO_LOCK, /"slides":"file:/)
  await keeps(project.id, PORTFOLIO_LOCK, /"actual":21\D/)

  // The audit of P7.1.
  await page.goto(`${project.path}/tools/${PARITY_INDEX}`)

  const inIndex = (name: string) => page.getByLabel(name, { exact: true })

  await type(
    page,
    inIndex("How it is shown otherwise, row 21"),
    "Read from the motor nameplate."
  )
  await inIndex("Team's check, row 5").click()
  await page.getByRole("option", { name: "Pass", exact: true }).click()
  await expect(total(page, "Parity")).toHaveText("100% parity verified")
  await keeps(project.id, PARITY_INDEX, /"id":"QA-05","check":"Pass"/)

  // The two open points: the team answers one, and the supervisor closes both.
  await page.goto(`${project.path}/thesis`)
  await rowOf(page, "Defence feedback", "FB-04")
    .getByRole("button", { name: "Answer" })
    .click()
  await dialog(page)
    .getByLabel("What did you change?")
    .fill("The photo stands beside the drawing.")
  await dialog(page).getByRole("button", { name: "Answer" }).click()
  await expect(dialog(page)).toHaveCount(0)

  const theirs = await browser.newContext()
  const lecturer = await theirs.newPage()

  await signIn(lecturer, supervisor.email)
  await lecturer.goto(`${project.path}/thesis`)

  for (const point of ["FB-03", "FB-04"]) {
    await rowOf(lecturer, "Defence feedback", point)
      .getByRole("button", { name: "Close", exact: true })
      .click()
    await dialog(lecturer)
      .getByRole("button", { name: `Close ${point}` })
      .click()
    await expect(dialog(lecturer)).toHaveCount(0)
    await expect(rowOf(lecturer, "Defence feedback", point)).toContainText(
      "Closed"
    )
  }

  for (const id of CHAPTER_IDS.slice(6)) {
    await lecturer.goto(`${project.path}/tools/${toolIdOf("02G", id)}`)
    await button(lecturer, "Approve").click()
    await dialog(lecturer).getByRole("button", { name: "Approve" }).click()
    await expect(dialog(lecturer)).toHaveCount(0)
    await expect(button(lecturer, "Approve")).toHaveCount(0)
  }

  // The release list, the signatures and the submission.
  await page.goto(phase)

  for (const id of ["G-7.1", "G-7.2", "G-7.3", "G-7.4", "T-1", "T-2"]) {
    await expect(rowOf(page, "Checks", id)).toContainText("Passed")
  }

  for (let row = 1; row <= 5; row += 1) {
    const release = rowOf(page, "Release list", `REL-0${row}`)

    await release.getByRole("radio", { name: "Checked", exact: true }).click()
    await expect(
      release.getByRole("radio", {
        name: "Checked",
        exact: true,
        checked: true,
      })
    ).toBeVisible()
  }

  const signOff = table(page, "Sign-off")

  await expect(signOff).toContainText(
    "Approved work of P1 to P6, and the thesis"
  )
  await expect(signOff).toContainText(
    "Rev B prototype, its tests and change orders"
  )
  await expect(signOff).toContainText("Assembly tree, parts list and drawings")

  for (let left = 3; left > 0; left -= 1) {
    const signs = signOff.getByRole("button", { name: /^Sign/ })

    await expect(signs).toHaveCount(left)
    await expect(signs.first()).toBeEnabled()
    await signs.first().click()
    await dialog(page).getByRole("button", { name: "Sign" }).click()
    await expect(dialog(page)).toHaveCount(0)
  }

  await button(page, "Submit for review").click()
  await expect(page.getByRole("main").locator("#phase-state")).toContainText(
    "In review"
  )

  // The final approval, which waits for the closing fee.
  await withDatabase((database) => settleClosingFee(database, project.id))
  await lecturer.goto(phase)
  await button(lecturer, "Give final approval").click()
  await dialog(lecturer)
    .getByRole("button", { name: "Give final approval" })
    .click()
  await expect(lecturer.getByRole("heading", { level: 1 })).toHaveText(
    "Phases to review"
  )
  await theirs.close()

  // Finished: the checklist says so, and no page asks for the fee, which is settled.
  await page.goto(lock)

  for (const id of ["ARC-01", "ARC-02", "ARC-03", "ARC-04"]) {
    await expect(rowOf(page, CHECKLIST, id)).toContainText("Done")
  }

  await expect(rowOf(page, CHECKLIST, "ARC-05")).toContainText("Optional")
  await expect(button(page, "Remove the file")).toHaveCount(0)

  for (const path of [lock, phase, project.path, `${project.path}/thesis`]) {
    await page.goto(path)
    await expect(page.getByRole("heading").first()).toBeVisible()
    await expect(page.locator("main")).not.toContainText(/closing fee/i)
  }

  // On a phone, in both themes, each row is a card and nothing scrolls sideways.
  await page.setViewportSize({ width: 375, height: 812 })

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const path of [lock, `${project.path}/portfolio`]) {
      await page.goto(path)
      await expect(page.getByRole("heading").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }

  // The leader shares the page, and a visitor opens it.
  await button(page, "Share").click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Share" })
    .click()
  await expect(page.getByText("Shared", { exact: true })).toBeVisible()

  const address = await page
    .getByRole("link", { name: "View page" })
    .getAttribute("href")

  const outside = await browser.newContext()
  const visitor = await outside.newPage()

  await visitor.goto(address!)
  await expect(visitor.getByText("Approved project")).toBeVisible()
  await outside.close()
})
