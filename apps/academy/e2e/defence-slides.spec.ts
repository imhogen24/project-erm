import { readFile } from "node:fs/promises"

import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { getTool } from "@imhogen/engine/tools/registry"

import "@/lib/tools"

import { toolRecords } from "@/db/schema"
import { slidesOf } from "@/lib/slides"
import { MASTER_SPEC } from "@/lib/tool-id"
import { samplePrototypePhase, sampleTestedSpec } from "@/samples/prototype"
import { approvedWorkIn } from "@/server/ai/practice"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { draftSlides } from "@/server/thesis/slides/draft-slides"

import {
  asPerson,
  joinAs,
  makePerson,
  putOnPlan,
  recordOf,
  saveAs,
  sidewaysScroll,
  signIn,
  withDatabase,
} from "./support/data"
import { exportFile } from "./support/export"
import { expect, test, type Page } from "./support/test"
import { makeThesis } from "./support/thesis"
import { standInForUploadThing } from "./support/upload-thing"

const SLIDES = "02G-SLIDES"

const MET = "The prototype met its targets"

const sampleSlidesAi: AiProvider = {
  model: "sample",
  ask({ text, schema }) {
    const rows = approvedWorkIn(text)!.parts.flatMap((part) => part.rows)

    const keysOf = (...names: string[]) =>
      names.map((name) => rows.find((row) => row.name === name)!.key)

    const slides = [
      {
        heading: MET,
        points: [
          {
            text: "Peeling efficiency 94.2%, target at least 92%",
            sources: keysOf("P6.3 TST-01", "P1.6 DS-022"),
          },
          {
            text: "Throughput 168 kg/hr, target at least 150 kg/hr",
            sources: keysOf("P6.3 TST-02", "P1.6 DS-001"),
          },
        ],
        part: "02F-P6.3:tests",
        say: { text: "Both were tested.", sources: keysOf("P6.3 TST-01") },
      },
      {
        heading: "The emergency stop works",
        points: [
          {
            text: "Drum at rest in 2.3 s, at most 3 s allowed",
            sources: keysOf("P6.3 TST-04", "P1.6 DS-010"),
          },
        ],
        part: "",
        say: { text: "", sources: [] },
      },
    ]

    return Promise.resolve({
      answer: readAnswer(schema, JSON.stringify({ slides })),
      tokens: { tokensIn: 0, tokensOut: 0 },
    })
  },
}

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true })

const slide = (page: Page, number: number) =>
  page.getByRole("group", { name: `Slide ${number}`, exact: true })

const box = (page: Page, count: number) =>
  page.getByRole("region", { name: `AI suggestions, ${count}`, exact: true })

// A last phase on Studio AI with one slide, and two that AI drafted.
async function makeSlides() {
  const made = await makeThesis()

  await putOnPlan(made.project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    for (const [toolId, values] of [
      [MASTER_SPEC, sampleTestedSpec] as const,
      ...samplePrototypePhase(),
    ]) {
      await database.insert(toolRecords).values({
        projectId: made.project.id,
        toolId,
        state: "locked",
        payload: withIdsGivenBy(getTool(toolId)!, values, values),
      })
    }
  })
  await saveAs(made.leader, made.project.id, SLIDES, {
    slides: [
      {
        heading: "What the machine must do",
        points: "Peel and grate",
        approved: `${MASTER_SPEC}:specifications`,
        say: "Spoken words",
      },
    ],
  })
  await withDatabase((database) =>
    draftSlides({
      ctx: asPerson(database, made.leader),
      input: { projectId: made.project.id, toolId: SLIDES },
      provider: sampleSlidesAi,
    })
  )

  return { ...made, path: `${made.project.path}/tools/${SLIDES}` }
}

async function download(page: Page, press: () => Promise<void>) {
  const started = page.waitForEvent("download")

  await press()

  const file = await started
  const content = await readFile(await file.path())

  return {
    name: file.suggestedFilename(),
    content,
    pages: await readPdf(content),
  }
}

const headings = async (projectId: string) =>
  slidesOf((await recordOf(projectId, SLIDES))?.payload).map(
    ({ heading }) => heading
  )

test("a student accepts a slide, moves it up and downloads the PDF, with the keyboard", async ({
  page,
}) => {
  test.slow()

  const { project, leader, path } = await makeSlides()

  await signIn(page, leader.email)
  await page.goto(path)
  await expect(
    page.getByRole("heading", { level: 1, name: "Defence slides", exact: true })
  ).toBeVisible()
  await expect(box(page, 2)).toContainText("New slide")
  await expect(box(page, 2)).toContainText("What to say")

  await button(page, `Accept: New slide, ${MET}`).focus()
  await page.keyboard.press("Enter")
  await expect(slide(page, 2).getByLabel(/^Heading/)).toHaveValue(MET)
  await expect(slide(page, 2)).toContainText("Test")
  await expect(slide(page, 2).getByLabel(/^Sources/)).toHaveValue(
    "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022"
  )

  await button(page, "Move up, slide 2").focus()
  await page.keyboard.press("Enter")
  await slide(page, 1)
    .getByLabel(/^Points/)
    .fill("Peeling efficiency 94.2%\nEdited by hand")

  // Typed a moment ago, and in the file all the same.
  const { name, pages } = await download(page, async () => {
    await button(page, "Download slides").focus()
    await page.keyboard.press("Enter")
  })

  expect(name).toMatch(/^Defence slides - .+\.pdf$/)
  expect(pages).toHaveLength(3)
  expect(pages[1]!.text).toContain("Edited by hand")
  expect(pages[2]!.text).toMatch(/The first \d+ of \d+ rows\./)
  expect(pages.map(({ text }) => text).join(" ")).not.toContain("Spoken words")
  expect(await headings(project.id)).toEqual([MET, "What the machine must do"])

  const printed = await download(page, () => exportFile(page, "PDF"))

  expect(printed.pages.map(({ text }) => text).join(" ")).toContain(
    "Spoken words"
  )
})

test("a wrong slide says so at its field until it is right, and a failed download can be tried again", async ({
  page,
}) => {
  const { leader, path } = await makeSlides()

  await signIn(page, leader.email)
  await page.goto(path)

  const points = slide(page, 1).getByLabel(/^Points/)
  const message = slide(page, 1).getByText("Use at most 6 points.")

  await points.fill("a\nb\nc\nd\ne\nf\ng")
  await expect(message).toBeVisible()
  await expect(points).toHaveAttribute("aria-invalid", "true")
  await points.fill("a\nb")
  await expect(message).toHaveCount(0)

  await page.route("**/slides/pdf", (route) => route.abort())
  await button(page, "Download slides").click()

  const failed = page.getByText("The PDF could not be made. Try again.")

  await expect(failed).toBeVisible()
  await page.unroute("**/slides/pdf")
  await download(page, () => button(page, "Download slides").click())
  await expect(failed).toHaveCount(0)
})

test("the forty-first slide is not added, and the message goes with the next removed", async ({
  page,
}) => {
  const { project, leader } = await makeThesis()

  await saveAs(leader, project.id, SLIDES, {
    slides: Array.from({ length: 40 }, (_, at) => ({ heading: `Slide ${at}` })),
  })
  await signIn(page, leader.email)
  await page.goto(`${project.path}/tools/${SLIDES}`)
  await button(page, "Add slide").click()

  const full = page.getByText("Use at most 40 slides.")

  await expect(full).toBeVisible()
  await expect(slide(page, 41)).toHaveCount(0)
  await button(page, "Remove slide 40").click()
  await page.getByRole("button", { name: "Remove", exact: true }).click()
  await expect(slide(page, 40)).toHaveCount(0)
  await expect(full).toHaveCount(0)
  await expect(button(page, "Remove slide 39")).toBeFocused()

  // On Academy Free a team writes and downloads, with the watermark, and has no draft.
  await expect(button(page, "Draft with AI")).toHaveCount(0)

  const { pages } = await download(page, () =>
    button(page, "Download slides").click()
  )

  expect(pages[0]!.pieces.some(({ isTurned }) => isTurned)).toBe(true)
})

test("practice slides, readers, the menu and a phone", async ({ page }) => {
  test.slow()

  const { project, leader, supervisor, path } = await makeSlides()
  const observer = await makePerson("Observer User")

  await joinAs(project.id, observer.id, "Observer")

  await signIn(page, supervisor.email)
  await page.goto(path)
  await expect(box(page, 2)).toBeVisible()
  await expect(page.getByRole("button", { name: /^Accept/ })).toHaveCount(0)
  await expect(button(page, "Download slides")).toBeVisible()

  await signIn(page, observer.email)
  await page.goto(path)
  await expect(button(page, "Download slides")).toBeVisible()
  await expect(page.getByText(/^AI suggestions/)).toHaveCount(0)

  await signIn(page, leader.email)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(path)

  for (let left = 2; left > 0; left -= 1) {
    await box(page, left)
      .getByRole("button", { name: /^Reject/ })
      .first()
      .click()
    await expect(box(page, left)).toHaveCount(0)
  }

  await button(page, "Draft with AI").click()

  const dialog = page.getByRole("dialog", { name: "Draft with AI" })

  await expect(dialog).toContainText(
    "The approved work of all phases is sent to Anthropic, an AI service."
  )
  await dialog.getByRole("button", { name: "Draft", exact: true }).click()
  await expect(box(page, 2)).toContainText("Practice: ")
  await expect(page.getByText("2 slides drafted.")).toBeAttached()
  expect(await sidewaysScroll(page)).toBe(0)
  await page.keyboard.press("t")
  expect(await sidewaysScroll(page)).toBe(0)

  await page.goto(`${project.path}/phases/02G`)
  await expect(page.locator("main")).not.toContainText("Defence slides")
  await page.goto(`${project.path}/work`)
  await expect(page.locator("main")).toContainText("Portfolio & Vault Lock")
  await expect(page.locator("main")).not.toContainText("Defence slides")
})

test("Portfolio & Vault Lock takes the file that was downloaded", async ({
  page,
}) => {
  const { project, leader, path } = await makeSlides()

  await standInForUploadThing(page, leader.id, project.id)
  await signIn(page, leader.email)
  await page.goto(path)

  const { name, content } = await download(page, () =>
    button(page, "Download slides").click()
  )

  await page.goto(`${project.path}/tools/02G-P7.3`)
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name, mimeType: "application/pdf", buffer: content })
  await expect(page.getByRole("link", { name: `Open ${name}` })).toBeVisible()
})
