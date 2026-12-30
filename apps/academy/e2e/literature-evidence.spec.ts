import { readFileSync } from "node:fs"
import path from "node:path"

import { files, personProjectRoles } from "@/db/schema"
import {
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { lockProject } from "@/server/projects/with-project"
import {
  BLOCKED_LEGAL_CLAIM,
  NO_LEGAL_CLAIM,
} from "@/workbooks/04C/evidence-tables"

import {
  makeReadyProject,
  openFieldInvestigation,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { expect, test, type Page } from "./support/test"
import { standInForUploadThing } from "./support/upload-thing"

async function makeFullReview({ withCanvas = true } = {}) {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { project, leader, supervisor } = made

  await saveAs(leader, project.id, RESEARCH_AIMS, sampleInquiry)
  await openFieldInvestigation(made)

  const picture = await withDatabase(async (database) => {
    let fileId = ""

    await database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      await movePhase(by, {
        workbook: "04B",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04C", now })
      await transaction
        .insert(personProjectRoles)
        .values([
          { projectId: project.id, personId: leader.id, role: "DE" },
          { projectId: project.id, personId: leader.id, role: "AN" },
        ])
        .onConflictDoNothing()

      if (withCanvas) {
        const [file] = await transaction
          .insert(files)
          .values({
            storage: "seed",
            key: `prisma-flow--e2e-${project.id}.png`,
            name: "prisma-flow.png",
            size: 1000,
            contentType: "image/png",
            uploadedBy: leader.id,
            projectId: project.id,
          })
          .returning({ id: files.id })

        fileId = `file:${file!.id}`
      }
    })

    return fileId
  })

  await saveAs(leader, project.id, SEARCH_STRATEGY, sampleSearch)
  await saveAs(leader, project.id, SOURCE_SCREENING, sampleScreening)
  await saveAs(leader, project.id, EVIDENCE_AND_PRIOR_ART, {
    ...sampleEvidence,
    ...(withCanvas && { prismaDiagram: { scene: picture, image: picture } }),
  })
  await saveAs(leader, project.id, SYNTHESIS_AND_GAPS, sampleSynthesis)

  return made
}

const toolOf = (project: { path: string }, toolId: string) =>
  `${project.path}/tools/${toolId}`

const cell = (page: Page, name: string, row: number) =>
  page.getByLabel(`${name}, row ${row}`, { exact: true })

const total = (page: Page, name: string) =>
  page.getByRole("status", { name, exact: true })

const checkRow = (page: Page, id: string) =>
  page
    .getByRole("table", { name: "Checks" })
    .getByRole("row")
    .filter({ hasText: id })

async function choose(page: Page, name: string, row: number, option: string) {
  await cell(page, name, row).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

const keeps = (projectId: string, toolId: string, text: RegExp) =>
  expect
    .poll(
      async () => JSON.stringify((await recordOf(projectId, toolId))?.payload),
      { timeout: 15_000 }
    )
    .toMatch(text)

test("lists all four 04C screens, filters P3.3 sources, and reacts to LIT-05, EVD-02, PAT-02 and GAP-R02", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFullReview()

  await signIn(page, leader.email)
  await page.goto(toolOf(project, EVIDENCE_AND_PRIOR_ART))

  const sidebar = page.getByRole("complementary", { name: "Sidebar" })

  for (const name of [
    "Search & Keywords",
    "Source Screening Log",
    "Evidence & Prior Art",
    "Synthesis & Gaps",
  ]) {
    await expect(sidebar.getByRole("link", { name })).toBeVisible()
  }

  await expect(
    page.getByText("This is a technical review only.", { exact: false })
  ).toBeVisible()
  await expect(total(page, "Citations verified")).toHaveText("8 of 8")
  await expect(total(page, "Included sources with no evidence")).toHaveText("-")
  await expect(total(page, "Prior art reviewed")).toHaveText("4 of 4")

  // P3.3 offers LIT-01 to LIT-08 and never LIT-09 or LIT-10.
  await cell(page, "Source", 1).click()
  await expect(page.getByRole("option", { name: /^LIT-01:/ })).toBeVisible()
  await expect(page.getByRole("option", { name: /^LIT-08:/ })).toBeVisible()
  await expect(page.getByRole("option", { name: /^LIT-09:/ })).toHaveCount(0)
  await expect(page.getByRole("option", { name: /^LIT-10:/ })).toHaveCount(0)
  await page.keyboard.press("Escape")

  // PAT-02 marked Blocked (Legal Claim) turns red and stops submission.
  await choose(page, "Legal FTO Claim?", 2, BLOCKED_LEGAL_CLAIM)
  await expect(cell(page, "Legal FTO Claim?", 2)).toHaveAttribute(
    "data-tone",
    "bad"
  )
  await expect(total(page, "Prior art reviewed")).toHaveText("3 of 4")
  await keeps(
    project.id,
    EVIDENCE_AND_PRIOR_ART,
    /"legalClaim":"Blocked \(Legal Claim\)"/
  )

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-05")).toContainText(
    "Legal claim: PAT-02. Compare only how it works, and remove the claim."
  )
  await expect(
    page.getByRole("button", { name: "Submit for review" })
  ).toBeDisabled()

  // Restore PAT-02, set EVD-02 Cite Verified? to No, check P3.4 & CHK-06.
  await page.goto(toolOf(project, EVIDENCE_AND_PRIOR_ART))
  await choose(page, "Legal FTO Claim?", 2, NO_LEGAL_CLAIM)
  await choose(page, "Cite Verified?", 2, "No")
  await expect(total(page, "Citations verified")).toHaveText("7 of 8")
  await keeps(project.id, EVIDENCE_AND_PRIOR_ART, /"verified":"No"/)

  await page.goto(toolOf(project, SYNTHESIS_AND_GAPS))
  await expect(total(page, "Themes verified")).toHaveText("3 of 4")
  await expect(total(page, "Uncited claims")).toHaveText("1")
  await expect(total(page, "Gaps routed")).toHaveText("4 of 4")

  // Downstream Phase offers P4 to P7 with full names, single pick.
  await cell(page, "Downstream Phase", 1).click()
  await expect(
    page.getByRole("option", { name: "P4 Compare technologies", exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole("option", { name: "P7 Proof of concept", exact: true })
  ).toBeVisible()
  await expect(page.getByRole("option", { name: /^P3 / })).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Routed? of GAP-R02 on No shows 3 of 4 at once (keyboard alone).
  await cell(page, "Routed?", 2).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("option", { name: "Yes" })).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(page.getByRole("option", { name: "No" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(cell(page, "Routed?", 2)).toHaveText("No")
  await expect(cell(page, "Routed?", 2)).toBeFocused()
  await expect(total(page, "Gaps routed")).toHaveText("3 of 4")
  await keeps(project.id, SYNTHESIS_AND_GAPS, /"routed":"No"/)

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-04")).toContainText(
    "Not settled yet: EVD-02."
  )
  await expect(checkRow(page, "CHK-06")).toContainText(
    "No verified evidence: SYN-02."
  )

  // Restore EVD-02 so CHK-06 now names GAP-R02.
  await page.goto(toolOf(project, EVIDENCE_AND_PRIOR_ART))
  await choose(page, "Cite Verified?", 2, "Yes")
  await expect(total(page, "Citations verified")).toHaveText("8 of 8")
  await expect
    .poll(
      async () =>
        JSON.stringify(
          (await recordOf(project.id, EVIDENCE_AND_PRIOR_ART))?.payload
        ),
      { timeout: 15_000 }
    )
    .not.toContain('"verified":"No"')

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-06")).toContainText(
    "Not settled yet: GAP-R02."
  )

  // Change LIT-05 to Pending on P3.2 -> EVD-05 has wrong source on P3.3 and CHK-04 names it.
  await page.goto(toolOf(project, SOURCE_SCREENING))
  await choose(page, "Stage Reached", 5, "Pending")
  await keeps(project.id, SOURCE_SCREENING, /"stage":"Pending"/)

  await page.goto(toolOf(project, EVIDENCE_AND_PRIOR_ART))
  await expect(page.getByText("LIT-05 is not one of the options")).toBeVisible()
  await expect(total(page, "Citations verified")).toHaveText("7 of 8")

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-04")).toContainText(
    "Not settled yet: EVD-05."
  )
})

test("can place a picture on the P3.3 canvas and keeps it after a reload", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeFullReview({ withCanvas: false })

  const picture = readFileSync(
    path.join(process.cwd(), "public", "seed-files", "prisma-flow.png")
  )

  await standInForUploadThing(page, leader.id, project.id)
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker")
    Reflect.deleteProperty(Window.prototype, "showOpenFilePicker")
  })
  await page.route("**/api/files/**", (route) =>
    route.request().url().includes("content=1")
      ? route.fulfill({
          json: { type: "excalidraw", elements: [], appState: {}, files: {} },
        })
      : route.fulfill({ contentType: "image/png", body: picture })
  )

  await signIn(page, leader.email)
  await page.goto(toolOf(project, EVIDENCE_AND_PRIOR_ART))

  await page.getByRole("button", { name: "Open canvas" }).click()

  const dialog = page.getByRole("dialog", {
    name: /PRISMA 2020 flow diagram/,
  })

  const canvas = dialog.locator("canvas.interactive")

  await expect(canvas).toBeVisible({ timeout: 60_000 })

  const fileChooserPromise = page.waitForEvent("filechooser")

  await dialog.getByTitle(/^Insert image/).click()
  await (
    await fileChooserPromise
  ).setFiles({
    name: "prisma-flow.png",
    mimeType: "image/png",
    buffer: picture,
  })

  const box = (await canvas.boundingBox())!

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await dialog.getByRole("button", { name: "Save and close" }).click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await keeps(project.id, EVIDENCE_AND_PRIOR_ART, /"prismaDiagram":\{/)

  await page.reload()
  await expect(page.getByRole("button", { name: "Edit" })).toBeVisible()
})

test("signs, submits and approves 04C, opening P4, and enforces Minimum evidence rows", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeFullReview()

  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/limits`)

  const limitRow = page
    .getByRole("row")
    .filter({ hasText: "Minimum evidence rows" })

  await expect(limitRow).toContainText("Literature and earlier inventions")
  await limitRow.getByRole("button", { name: "Change" }).click()

  const dialog = page.getByRole("dialog")

  await dialog.getByLabel("Value").fill("9")
  await dialog.getByLabel("Why").fill("Need nine sources extracted.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  await page.goto(`${project.path}/phases/04C`)
  await expect(checkRow(page, "CHK-04")).toContainText(
    "Only 8 of 9 evidence rows are complete."
  )

  // Set back to 6 and verify P3.3 and P3.4 are read-only for the supervisor.
  await page.goto(`${project.path}/limits`)
  await limitRow.getByRole("button", { name: "Change" }).click()
  await dialog.getByLabel("Value").fill("6")
  await dialog.getByLabel("Why").fill("Restore standard threshold.")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toHaveCount(0)

  for (const [toolId, label] of [
    [EVIDENCE_AND_PRIOR_ART, "Theme"],
    [SYNTHESIS_AND_GAPS, "Planned Method"],
  ] as const) {
    await page.goto(toolOf(project, toolId))
    await expect(cell(page, label, 1)).toBeDisabled()
    await expect(page.getByRole("button", { name: "Add row" })).toHaveCount(0)
  }

  // Leader ticks all 4 release rows, signs as DE, AN and PL, and submits.
  await page.context().clearCookies()
  await signIn(page, leader.email)
  await page.goto(`${project.path}/phases/04C`)

  for (const id of [
    "CHK-01",
    "CHK-02",
    "CHK-03",
    "CHK-04",
    "CHK-05",
    "CHK-06",
  ]) {
    await expect(checkRow(page, id)).toContainText("Passed")
  }

  const releases = page.getByRole("table", { name: "Release list" })

  for (const id of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await releases
      .getByRole("row")
      .filter({ hasText: id })
      .getByRole("radio", { name: "Checked", exact: true })
      .click()
  }

  const signOff = page.getByRole("table", { name: "Sign-off" })

  for (const role of ["Design Lead", "Analysis & Simulation", "Project Lead"]) {
    await signOff
      .getByRole("row")
      .filter({ hasText: role })
      .getByRole("button", { name: "Sign" })
      .click()

    const signDialog = page.getByRole("dialog")

    await signDialog.getByRole("button", { name: "Sign" }).click()
    await expect(signDialog).toHaveCount(0)
  }

  await page.getByRole("button", { name: "Submit for review" }).click()
  await expect(page.getByText("In review").first()).toBeVisible()

  // Supervisor approves, locking 04C and opening P4 with its two screens.
  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/phases/04C`)
  await page.getByRole("button", { name: "Approve" }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Approve" })
    .click()
  await expect(page).toHaveURL(/\/reviews$/)

  await page.goto(`${project.path}/phases/04C`)
  await expect(page.getByText("Approved").first()).toBeVisible()
  await page.goto(`${project.path}/phases/04D`)
  await expect(
    page.getByRole("main").getByText("Open", { exact: true }).first()
  ).toBeVisible()
  await expect(page.getByRole("table", { name: "Screens" })).toContainText(
    "P4.1 Criteria & Weights"
  )
})

test("on a phone each row is a card and nothing scrolls sideways in light and dark", async ({
  page,
}) => {
  const { project, leader } = await makeFullReview()

  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page, leader.email)

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })

    for (const toolId of [EVIDENCE_AND_PRIOR_ART, SYNTHESIS_AND_GAPS]) {
      await page.goto(toolOf(project, toolId))
      await expect(page.getByRole("table").first()).toBeVisible()
      expect(await sidewaysScroll(page)).toBe(0)
    }
  }
})
