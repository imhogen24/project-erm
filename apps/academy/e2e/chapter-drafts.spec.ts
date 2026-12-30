import { readFile } from "node:fs/promises"

import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { z } from "zod"

import "@/lib/tools"

import { aiSuggestions, phaseSubmissions, toolRecords } from "@/db/schema"
import { DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { sampleBrief } from "@/samples/brief"
import { samplePrototypePhase, sampleTestedSpec } from "@/samples/prototype"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { saveScreen } from "@/server/phases/save-screen"
import { acceptDraftSection } from "@/server/thesis/draft/decide-draft"
import { draftChapter } from "@/server/thesis/draft/draft-chapter"

import {
  asPerson,
  joinAs,
  makePerson,
  putOnPlan,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { exportFile } from "./support/export"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"

const PHONE = { width: 375, height: 812 }

const draftButton = (page: Page) =>
  page.getByRole("button", { name: "Draft with AI", exact: true })

const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Draft with AI" })

const suggestionsBox = (page: Page, count: number) =>
  page.getByRole("region", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const suggestionsHeading = (page: Page, count: number) =>
  page.getByRole("heading", {
    name: `AI suggestions, ${count}`,
    exact: true,
  })

const reviewBox = (page: Page) =>
  page.getByRole("region", { name: "Review", exact: true })

const sectionGroup = (page: Page, number: number) =>
  page.getByRole("group", { name: `Section ${number}`, exact: true })

const sentMaterial = z.object({
  parts: z.array(
    z.object({
      rows: z.array(z.object({ key: z.string(), name: z.string() })),
    })
  ),
})

function keysByName(text: string): Map<string, string> {
  const parsed = sentMaterial.parse(JSON.parse(text))

  return new Map(
    parsed.parts.flatMap(({ rows }) =>
      rows.map(({ key, name }) => [name, key] as const)
    )
  )
}

const ch08Provider: AiProvider = {
  model: "sample",
  async ask({ text, schema }) {
    const keys = keysByName(text)
    const keyOf = (name: string) => keys.get(name)!

    return {
      answer: readAnswer(
        schema,
        JSON.stringify({
          sections: [
            {
              heading: "Tests against the specification",
              paragraphs: [
                {
                  text: "Peeling efficiency was 94.2%, against a target of at least 92%.",
                  sources: [keyOf("P6.3 TST-01"), keyOf("P1.6 DS-022")],
                },
                {
                  text: "The grater handled 168 kg/hr, against a target of at least 150 kg/hr.",
                  sources: [keyOf("P6.3 TST-02"), keyOf("P1.6 DS-001")],
                },
              ],
              parts: ["02F-P6.3:tests"],
            },
            {
              heading: "Emergency stop",
              paragraphs: [
                {
                  text: "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s.",
                  sources: [keyOf("P6.3 TST-04"), keyOf("P1.6 DS-010")],
                },
              ],
              parts: [],
            },
          ],
        })
      ),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}

const ch07Provider: AiProvider = {
  model: "sample",
  async ask({ text, schema }) {
    const keys = keysByName(text)
    const keyOf = (name: string) => keys.get(name)!

    return {
      answer: readAnswer(
        schema,
        JSON.stringify({
          sections: [
            {
              heading: "Design requirements summary",
              paragraphs: [
                {
                  text: "The grater target is at least 150 kg/hr.",
                  sources: [keyOf("P1.6 DS-001")],
                },
              ],
              parts: [],
            },
          ],
        })
      ),
      tokens: { tokensIn: 0, tokensOut: 0 },
    }
  },
}

async function makeDraftedThesis() {
  const made = await makeThesis({
    "CH-06": {
      sections: [{ heading: "FEA summary", text: "Peak stress within limit." }],
    },
    "CH-07": {
      sections: [{ heading: "CAD summary", text: "Assembly verified." }],
    },
    "CH-08": {
      sections: [{ heading: "Emergency stop" }],
    },
  })

  await putOnPlan(made.project.workspace.id, "studio_ai")

  const approvedScreens = [
    { toolId: DESIGN_BRIEF, values: sampleBrief },
    { toolId: MASTER_SPEC, values: sampleTestedSpec },
    ...samplePrototypePhase().map(([toolId, values]) => ({ toolId, values })),
  ]

  await withDatabase(async (database) => {
    for (const { toolId, values } of approvedScreens) {
      const tool = getTool(toolId)!
      const payload = withIdsGivenBy(tool, values, values)

      await database.insert(toolRecords).values({
        projectId: made.project.id,
        toolId,
        state: "locked",
        payload,
      })
    }

    // One accepted drafted section on CH-07 (using CH-02 which reads all phases, or CH-07?
    // CH-07 reads 02E, so put one on CH-02 or give 02E; actually CH-02 has from: []!).
    const ctx = asPerson(database, made.leader)

    await draftChapter({
      ctx,
      input: { projectId: made.project.id, toolId: "02G-CH-02" },
      provider: ch07Provider,
    })

    const [ch02Record] = await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, made.project.id))
      .then((rows) => rows.filter(({ toolId }) => toolId === "02G-CH-02"))

    const [ch02Suggestion] = await database
      .select()
      .from(aiSuggestions)
      .where(eq(aiSuggestions.recordId, ch02Record!.id))

    await acceptDraftSection({
      ctx,
      input: {
        projectId: made.project.id,
        toolId: "02G-CH-02",
        suggestionId: ch02Suggestion!.id,
      },
    })

    await draftChapter({
      ctx,
      input: { projectId: made.project.id, toolId: "02G-CH-08" },
      provider: ch08Provider,
    })
  })

  return made
}

async function exportChapterPdf(page: Page) {
  const started = page.waitForEvent("download")

  await exportFile(page, "PDF")

  const file = await started

  return (await readPdf(await readFile(await file.path())))
    .map(({ text }) => text)
    .join("\n")
}

test("student inspects sources, accepts both drafted sections, edits, exports PDF, and drafts CH-09 with keyboard alone", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeDraftedThesis()

  await signIn(page, leader.email)

  // CH-01 and CH-10 have no Draft with AI button.
  await page.goto(`${project.path}/tools/02G-CH-01`)
  await expect(draftButton(page)).toHaveCount(0)

  await page.goto(`${project.path}/tools/02G-CH-10`)
  await expect(draftButton(page)).toHaveCount(0)

  // CH-02 has 1 accepted drafted section in Review; CH-06 has none.
  await page.goto(`${project.path}/tools/02G-CH-02`)
  await expect(reviewBox(page)).toContainText("Drafted with AI")
  await expect(reviewBox(page)).toContainText("1 section")

  await page.goto(`${project.path}/tools/02G-CH-06`)
  await expect(reviewBox(page)).not.toContainText("Drafted with AI")

  // CH-08 shows Draft with AI and AI suggestions, 2.
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(draftButton(page)).toBeVisible()

  await draftButton(page).click()
  await expect(dialog(page)).toContainText(
    "The approved work of P6 Prototype and tests is sent to Anthropic, an AI service."
  )
  await dialog(page).getByRole("button", { name: "Cancel" }).click()
  await expect(dialog(page)).toHaveCount(0)

  const box = suggestionsBox(page, 2)

  await expect(box).toContainText("Tests against the specification")
  await expect(box).toContainText(
    "Peeling efficiency was 94.2%, against a target of at least 92%. (P6.3 TST-01; P1.6 DS-022)"
  )
  await expect(box).toContainText(
    "The grater handled 168 kg/hr, against a target of at least 150 kg/hr. (P6.3 TST-02; P1.6 DS-001)"
  )
  await expect(box).toContainText("Emergency stop")
  await expect(box).toContainText(
    "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s. (P6.3 TST-04; P1.6 DS-010)"
  )

  // Open Sources -> shows row content and link to screen.
  await box.getByText("Sources, 4").click()
  await expect(box).toContainText("Peeling Efficiency")
  await expect(box).toContainText("94.2")
  await expect(box.getByRole("link", { name: "P6.3 TST-01" })).toHaveAttribute(
    "href",
    `${project.path}/tools/02F-P6.3`
  )

  // Before accepting: PDF prints neither drafted section.
  const pdfBefore = await exportChapterPdf(page)

  expect(pdfBefore).not.toContain("Tests against the specification")
  expect(pdfBefore).not.toContain("After the emergency stop")

  // Accept first -> adds section 2 with text and pick at once; focus goes to next suggestion.
  await box
    .getByRole("button", {
      name: "Accept: New section, Tests against the specification",
    })
    .click()

  await expect(
    suggestionsBox(page, 1).getByRole("heading", { name: "Text for a section" })
  ).toBeFocused()
  await expect(sectionGroup(page, 2).getByLabel("Heading")).toHaveValue(
    "Tests against the specification"
  )
  await expect(sectionGroup(page, 2).getByLabel("Text")).toHaveValue(
    /Peeling efficiency was 94\.2%/
  )
  await expect(sectionGroup(page, 2)).toContainText("P6.3")

  // Accept second -> fills Emergency stop, adds no 3rd section; focus goes to sheet.
  await suggestionsBox(page, 1)
    .getByRole("button", { name: "Accept: Text for a section, Emergency stop" })
    .click()

  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)
  await expect(page.locator("#chapter-sheet")).toBeFocused()
  await expect(sectionGroup(page, 1).getByLabel("Text")).toHaveValue(
    /After the emergency stop/
  )
  await expect(sectionGroup(page, 3)).toHaveCount(0)
  await expect(reviewBox(page)).toContainText("Drafted with AI")
  await expect(reviewBox(page)).toContainText("2 sections")

  // Typing afterwards saves and persists on reload.
  await sectionGroup(page, 1)
    .getByLabel("Text")
    .fill(
      "After the emergency stop the drum came to rest in 2.3 s. Verified on site."
    )
  await expect(page.getByText("✓ Saved").first()).toBeVisible({
    timeout: 30_000,
  })
  await page.reload()
  await expect(sectionGroup(page, 1).getByLabel("Text")).toHaveValue(
    /Verified on site\./
  )

  // After accepting: PDF prints both sections and the P6.3 tests table.
  const pdfAfter = await exportChapterPdf(page)

  expect(pdfAfter).toContain("Tests against the specification")
  expect(pdfAfter).toContain("Verified on site.")
  expect(pdfAfter).toContain("TST-01")

  // CH-09 (not started yet): Draft with AI via keyboard alone -> 2 practice sections -> reject both -> Nothing to add.
  await page.goto(`${project.path}/tools/02G-CH-09`)
  await draftButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(dialog(page)).toContainText(
    "The approved work of all phases is sent to Anthropic, an AI service."
  )
  await dialog(page).getByRole("button", { name: "Draft", exact: true }).focus()
  await page.keyboard.press("Enter")

  await expect(dialog(page)).toHaveCount(0)
  await expect(suggestionsHeading(page, 2)).toBeFocused()
  await expect(
    page.getByRole("status").filter({ hasText: "2 sections drafted." })
  ).toBeAttached()

  await suggestionsBox(page, 2)
    .getByRole("button", { name: /^Reject:/ })
    .first()
    .focus()
  await page.keyboard.press("Enter")
  await expect(suggestionsHeading(page, 1)).toBeVisible()

  await suggestionsBox(page, 1)
    .getByRole("button", { name: /^Reject:/ })
    .first()
    .focus()
  await page.keyboard.press("Enter")
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)
  await expect(page.locator("#chapter-sheet")).toBeFocused()

  // Asking again says "Nothing to add."
  await draftButton(page).click()
  await dialog(page).getByRole("button", { name: "Draft", exact: true }).click()
  await expect(dialog(page)).toContainText("Nothing to add.")
  await dialog(page).getByRole("button", { name: "Cancel" }).click()

  // Moving to another chapter clears the screen-reader announcement.
  await page.goto(`${project.path}/tools/02G-CH-06`)
  await expect(
    page.getByRole("status").filter({ hasText: "2 sections drafted." })
  ).toHaveCount(0)
})

test("enforces role and plan visibility, dark mode, and 375px layout without sideways scroll", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeDraftedThesis()
  const observer = await makePerson("Observer User")

  await joinAs(project.id, observer.id, "Observer")

  // Supervisor sees waiting sections without buttons, no Draft with AI, and sees Drafted with AI on CH-02.
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(draftButton(page)).toHaveCount(0)
  await expect(suggestionsBox(page, 2)).toBeVisible()
  await expect(
    suggestionsBox(page, 2).getByRole("button", { name: /^Accept:/ })
  ).toHaveCount(0)
  await expect(
    suggestionsBox(page, 2).getByRole("button", { name: /^Reject:/ })
  ).toHaveCount(0)

  await page.goto(`${project.path}/tools/02G-CH-02`)
  await expect(reviewBox(page)).toContainText("Drafted with AI")
  await expect(reviewBox(page)).toContainText("1 section")

  // Observer sees neither box nor button.
  await signIn(page, observer.email)
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(draftButton(page)).toHaveCount(0)
  await expect(
    page.getByRole("heading", { name: /^AI suggestions/ })
  ).toHaveCount(0)

  // Light, dark and 375px as student with no sideways scroll.
  await signIn(page, leader.email)
  await page.setViewportSize(PHONE)
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(suggestionsBox(page, 2)).toBeVisible()
  await suggestionsBox(page, 2).getByText("Sources, 4").click()
  expect(await sidewaysScroll(page)).toBe(0)

  // Switch to dark mode via T shortcut and verify no sideways scroll.
  await page.keyboard.press("t")
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  expect(await sidewaysScroll(page)).toBe(0)

  // On Capstone Pro and Academy Free, Draft with AI disappears while waiting sections remain.
  for (const plan of ["capstone_pro", "academy_free"] as const) {
    await putOnPlan(project.workspace.id, plan)
    await page.reload()
    await expect(draftButton(page)).toHaveCount(0)
    await expect(suggestionsBox(page, 2)).toBeVisible()
  }
})

test("after the last phase was sent back a student drafts again, and the supervisor sees what waits", async ({
  page,
}) => {
  test.slow()

  const { project, leader, supervisor } = await makeDraftedThesis()

  await withDatabase((database) =>
    database.insert(phaseSubmissions).values({
      projectId: project.id,
      workbook: "02G",
      submittedBy: leader.id,
      submittedAt: new Date(),
      decision: "sent_back",
      comment: "Say more about the tests",
      decidedBy: supervisor.id,
      decidedAt: new Date(),
      checkResults: [],
      limitValues: {},
    })
  )

  const [phase] = await withDatabase((database) =>
    phaseStatesOf(database, [project.id]).then((phases) =>
      phases.filter(({ workbook }) => workbook === "02G")
    )
  )

  expect(phase?.state).toBe("sent_back")

  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(draftButton(page)).toBeVisible()
  await expect(suggestionsBox(page, 2)).toBeVisible()

  await page.goto(`${project.path}/tools/02G-CH-09`)
  await draftButton(page).click()
  await dialog(page).getByRole("button", { name: "Draft", exact: true }).click()
  await expect(suggestionsHeading(page, 2)).toBeFocused()

  await page.context().clearCookies()
  await signIn(page, supervisor.email)
  await page.goto(`${project.path}/tools/02G-CH-09`)
  await expect(suggestionsBox(page, 2)).toBeVisible()
  await expect(draftButton(page)).toHaveCount(0)
})

test("locks the sheet during a slow Accept, keeps another student's edits across Draft, and restores focus on Reload", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeDraftedThesis()
  const teammate = await makePerson("Kofi Teammate")

  await joinAs(project.id, teammate.id, "TE")

  await signIn(page, leader.email)

  // 1. Slow Accept: sheet becomes inert while Accept runs so typing cannot vanish.
  await page.goto(`${project.path}/tools/02G-CH-08`)
  await expect(suggestionsBox(page, 2)).toBeVisible()

  let releaseAccept!: () => void

  const acceptHeld = new Promise<void>((resolve) => {
    releaseAccept = resolve
  })

  let acceptStarted!: () => void

  const started = new Promise<void>((resolve) => {
    acceptStarted = resolve
  })

  await page.route(`**/tools/02G-CH-08`, async (route) => {
    if (route.request().method() === "POST") {
      acceptStarted()
      await acceptHeld
    }

    await route.continue()
  })

  const acceptFirst = suggestionsBox(page, 2)
    .getByRole("button", {
      name: "Accept: New section, Tests against the specification",
    })
    .click()

  await started
  await expect(page.locator("#chapter-sheet form")).toHaveAttribute("inert", "")
  releaseAccept()
  await acceptFirst
  await page.unroute(`**/tools/02G-CH-08`)

  await expect(suggestionsBox(page, 1)).toBeVisible()
  await expect(page.locator("#chapter-sheet form")).not.toHaveAttribute(
    "inert",
    ""
  )

  // 2. Refused Accept followed by Reload keeps the same suggestion IDs and restores focus to its heading.
  await withDatabase(async (database) => {
    const [ch08] = await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, project.id))
      .then((rows) => rows.filter(({ toolId }) => toolId === "02G-CH-08"))

    await saveScreen({
      ctx: asPerson(database, teammate),
      input: {
        projectId: project.id,
        toolId: "02G-CH-08",
        expectedUpdatedAt: ch08!.updatedAt,
        values: {
          ...ch08!.payload,
          sections: [
            {
              heading: "Emergency stop",
              text: "Teammate filled this already.",
            },
            {
              heading: "Tests against the specification",
              text: "Kept section.",
              approved: "02F-P6.3:tests",
            },
          ],
        },
      },
    })
  })

  await suggestionsBox(page, 1)
    .getByRole("button", { name: "Accept: Text for a section, Emergency stop" })
    .click()

  await expect(suggestionsBox(page, 1)).toContainText("This is there already.")

  const reloadButton = suggestionsBox(page, 1).getByRole("button", {
    name: "Reload",
    exact: true,
  })

  await expect(reloadButton).toBeFocused()
  await reloadButton.click()

  await expect(reloadButton).toHaveCount(0)
  await expect(
    suggestionsBox(page, 1).getByRole("heading", { name: "Text for a section" })
  ).toBeFocused()
  await expect(sectionGroup(page, 1).getByLabel("Text")).toHaveValue(
    "Teammate filled this already."
  )

  // 3. Two students on one chapter: teammate saves while leader drafts, then leader types and teammate's text stays.
  await page.goto(`${project.path}/tools/02G-CH-06`)
  await expect(sectionGroup(page, 1).getByLabel("Heading")).toHaveValue(
    "FEA summary"
  )

  await draftButton(page).click()

  await withDatabase(async (database) => {
    const [ch06] = await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, project.id))
      .then((rows) => rows.filter(({ toolId }) => toolId === "02G-CH-06"))

    await saveScreen({
      ctx: asPerson(database, teammate),
      input: {
        projectId: project.id,
        toolId: "02G-CH-06",
        expectedUpdatedAt: ch06!.updatedAt,
        values: {
          sections: [
            {
              heading: "FEA summary",
              text: "Peak stress within limit. Kofi checked mesh convergence.",
            },
          ],
        },
      },
    })
  })

  await dialog(page).getByRole("button", { name: "Draft", exact: true }).click()
  await expect(dialog(page)).toContainText("There is no approved work")
  await dialog(page).getByRole("button", { name: "Cancel" }).click()

  // Also test when Draft succeeds on CH-09 while teammate wrote a section first.
  await page.goto(`${project.path}/tools/02G-CH-09`)
  await draftButton(page).click()

  await withDatabase(async (database) => {
    await saveScreen({
      ctx: asPerson(database, teammate),
      input: {
        projectId: project.id,
        toolId: "02G-CH-09",
        values: {
          sections: [
            { heading: "Kofi conclusion", text: "Kofi's verified conclusion." },
          ],
        },
      },
    })
  })

  await dialog(page).getByRole("button", { name: "Draft", exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(suggestionsHeading(page, 2)).toBeFocused()
  await expect(sectionGroup(page, 1).getByLabel("Text")).toHaveValue(
    "Kofi's verified conclusion."
  )

  // Leader types in Estimated pages; Kofi's conclusion stays intact on reload.
  await page.getByLabel("Estimated pages").fill("4")
  await expect(page.getByText("✓ Saved").first()).toBeVisible({
    timeout: 30_000,
  })
  await page.reload()
  await expect(sectionGroup(page, 1).getByLabel("Text")).toHaveValue(
    "Kofi's verified conclusion."
  )
  await expect(page.getByLabel("Estimated pages")).toHaveValue("4")
})
