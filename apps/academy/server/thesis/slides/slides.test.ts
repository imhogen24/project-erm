import type { JsonObject } from "@imhogen/engine/db/schema"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { eq } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import "@/lib/tools"

import {
  aiRequests,
  personProjectRoles,
  phaseSubmissions,
  projectClients,
  projectDetails,
  toolRecords,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { slidesOf } from "@/lib/slides"
import {
  CONCEPT_SYNTHESIS,
  MASTER_SPEC,
  PARITY_INDEX,
  TEST_VS_SPEC,
  toolIdOf,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { screenContent } from "@/server/pdf/screen-pdf"
import { slidesContent, slidesPdf } from "@/server/pdf/slides-pdf"
import { askForChange } from "@/server/phases/ask-change"
import { approvePhase, sendBackPhase } from "@/server/phases/decide-phase"
import { recordsOf } from "@/server/phases/phase-work"
import { readCompleteness } from "@/server/phases/read-completeness"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { refused, type Team } from "@/server/phases/testing"
import { submitThesis } from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"
import { answerDraft } from "@/server/thesis/draft/answer-draft"
import {
  answerAcceptDraft,
  answerRejectDraft,
} from "@/server/thesis/draft/answer-draft-decision"
import { draftChapter } from "@/server/thesis/draft/draft-chapter"
import { readDraftSuggestions } from "@/server/thesis/draft/read-draft-suggestions"
import {
  createDraftWorld,
  keyIn,
  type Route,
} from "@/server/thesis/draft/testing-draft"
import { readProjectWork } from "@/server/work/read-work"

import { draftSlides } from "./draft-slides"
import type { AiSlides } from "./slides-schema"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createDraftWorld()

const { database, ctx, recordOf, storedOn } = world

const OWN = "http://localhost:3001"

const SLIDES = toolIdOf("02G", "SLIDES")

const NOT_FOUND = "Page not found"

const NOT_REFUSED = "it was not refused"

const SPEC = `${MASTER_SPEC}:specifications`

const TESTS = `${TEST_VS_SPEC}:tests`

const MET = "The prototype met its targets"

let team: Team

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", OWN)
  vi.stubEnv("ANTHROPIC_API_KEY", "")
  team = await world.begin()
})

afterEach(() => vi.unstubAllEnvs())

afterAll(async () => {
  await database.pool.end()
})

type Drafted = AiSlides["slides"][number]

// An AI that answers with these slides, for the text it is sent.
const answering = (
  slidesFor: (key: (name: string) => string, text: string) => Drafted[]
) => {
  const sent: string[] = []

  const provider: AiProvider = {
    model: "fake",
    ask: ({ text, schema }) => {
      sent.push(text)

      return Promise.resolve({
        answer: readAnswer(
          schema,
          JSON.stringify({
            slides: slidesFor((name) => keyIn(text, name), text),
          })
        ),
        tokens: { tokensIn: 1, tokensOut: 1 },
      })
    },
  }

  return { provider, sent }
}

const slide = (
  heading: string,
  points: Drafted["points"],
  change: Partial<Drafted> = {}
): Drafted => ({
  heading,
  points,
  part: "",
  say: { text: "", sources: [] },
  ...change,
})

const met = (key: (name: string) => string) =>
  slide(
    MET,
    [
      {
        text: "Peeling efficiency 94.2%, target at least 92%",
        sources: [key("P6.3 TST-01"), key("P1.6 DS-022")],
      },
      {
        text: "Throughput 168 kg/hr, target at least 150 kg/hr",
        sources: [key("P6.3 TST-02"), key("P1.6 DS-001")],
      },
    ],
    { part: TESTS }
  )

const draft = (
  slidesFor: Parameters<typeof answering>[0],
  actor = team.kwaku,
  now?: Date
) =>
  draftSlides({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: SLIDES },
    provider: answering(slidesFor).provider,
    now,
  })

async function save(slides: JsonObject[], actor = team.kwaku, toolId = SLIDES) {
  const record = await recordOf(team, toolId)

  return saveScreen({
    ctx: ctx(actor),
    input: {
      projectId: team.id,
      toolId,
      values: { slides },
      expectedUpdatedAt: record?.updatedAt,
    },
  })
}

const sheet = async () => slidesOf((await recordOf(team, SLIDES))?.payload)

const decide = async (
  answer: typeof answerAcceptDraft,
  actor = team.kwaku,
  index = 0
) =>
  answer(ctx(actor), {
    projectId: team.id,
    toolId: SLIDES,
    suggestionId: (await storedOn(team, SLIDES))[index]!.id,
  })

async function box(actor = team.kwaku, isPhaseOpen = true) {
  const record = await recordOf(team, SLIDES)

  const found = await readDraftSuggestions({
    database,
    actor,
    opened: await openProject({
      ctx: ctx(actor),
      input: { projectId: team.id },
    }),
    toolId: SLIDES,
    recordId: record?.id,
    payload: record?.payload,
    isPhaseOpen,
  })

  return found.box
}

const content = (actor = team.kwaku) =>
  slidesContent({ ctx: ctx(actor), input: { projectId: team.id }, now: NOW })

const readAs = (actor: string) => refused(content(actor).then(() => undefined))

const lastPhase = (actor = team.kwaku) =>
  readPhase({ ctx: ctx(actor), input: { projectId: team.id, workbook: "02G" } })

// Everything the last phase needs, saved and not yet signed.
async function fillPhase() {
  await database
    .insert(personProjectRoles)
    .values([
      { personId: team.abena, projectId: team.id, role: "CA" },
      { personId: team.esi, projectId: team.id, role: "TE" },
    ])
    .onConflictDoNothing()
  // Only a part of the second phase is there, which its audit would find.
  await database
    .delete(toolRecords)
    .where(eq(toolRecords.toolId, CONCEPT_SYNTHESIS))
  await submitThesis(database, {
    projectId: team.id,
    track: "AC-PD",
    workbook: "02G",
    by: team.kwaku,
    at: NOW,
  })
  await database
    .update(toolRecords)
    .set({ state: "draft", submittedBy: null, submittedAt: null })
    .where(eq(toolRecords.state, "submitted"))
}

async function signAll() {
  for (const [actor, role] of [
    [team.kwaku, "PL"],
    [team.esi, "DE"],
    [team.abena, "CA"],
  ] as const) {
    const { version } = await lastPhase(actor)

    await signPhase({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        workbook: "02G",
        role,
        version,
        comment: "",
      },
    })
  }
}

describe("a draft of the slides", () => {
  it("sends all phases and the headings there are, and waits without changing the sheet", async () => {
    await save([{ heading: "The problem", say: "Hello" }])

    const { provider, sent } = answering((key) => [met(key)])

    await expect(
      draftSlides({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: SLIDES },
        provider,
      })
    ).resolves.toEqual({ count: 1 })

    const material = JSON.parse(sent[0]!)

    expect(material.slides).toEqual(["The problem"])
    expect(material.limitations).toBeUndefined()
    expect(material.parts.map(({ code }: { code: string }) => code)).toEqual(
      expect.arrayContaining([SPEC, TESTS])
    )
    expect(await sheet()).toHaveLength(1)
    expect(await box()).toMatchObject({
      mayDecide: true,
      suggestions: [
        {
          title: "New slide",
          heading: MET,
          paragraphs: [
            "Peeling efficiency 94.2%, target at least 92%",
            "Throughput 168 kg/hr, target at least 150 kg/hr",
          ],
          picks: [{ code: TESTS }],
        },
      ],
    })
  })

  it.each<[Route, string]>([
    ["AC-PR-A", "03H-SLIDES"],
    ["AC-RD", "04H-SLIDES"],
  ])("is there on %s", async (route, toolId) => {
    team = await world.begin(route)

    const answer = await answerDraft(
      new Request(`${OWN}/api`, {
        method: "POST",
        headers: { origin: OWN, "content-type": "application/json" },
      }),
      {
        ctx: () => Promise.resolve(ctx(team.kwaku)),
        input: { projectId: team.id, toolId },
      }
    )

    expect(await answer.json()).toEqual({ status: "done", count: 2 })
    // The slides of another route have none.
    expect(await refused(draft((key) => [met(key)]))).toBe(
      "AI drafts are not available right now."
    )
  })

  it("is two practice slides without a key, and nothing once they were rejected", async () => {
    const ask = async () => {
      const answer = await answerDraft(
        new Request(`${OWN}/api`, {
          method: "POST",
          headers: { origin: OWN, "content-type": "application/json" },
        }),
        {
          ctx: () => Promise.resolve(ctx(team.kwaku)),
          input: { projectId: team.id, toolId: SLIDES },
        }
      )

      return answer.json()
    }

    expect(await ask()).toEqual({ status: "done", count: 2 })

    for (const { cells } of await storedOn(team, SLIDES)) {
      expect(cells.heading).toMatch(/^Practice: /)
    }

    await decide(answerRejectDraft, team.kwaku, 0)
    await decide(answerRejectDraft, team.kwaku, 1)
    expect(await sheet()).toEqual([])
    expect(await ask()).toEqual({ status: "done", count: 0 })
  })

  it("counts with the drafts of chapters, and says when one is running", async () => {
    for (let count = 0; count < 20; count += 1) {
      await (count % 2 === 0
        ? draft(() => [])
        : draftChapter({
            ctx: ctx(team.kwaku),
            input: { projectId: team.id, toolId: "02G-CH-09" },
            provider: world.ai.provider,
          }))
    }

    expect(await refused(draft(() => []))).toBe(
      "This project has asked for 20 drafts in 24 hours. Try again later."
    )
  })

  it("asks the AI for nothing once the sheet is full, with the slides that wait", async () => {
    const requests = () =>
      database.$count(aiRequests, eq(aiRequests.projectId, team.id))

    const rows = Array.from({ length: 39 }, (_, at) => ({
      heading: `Slide ${at}`,
    }))

    await save(rows)
    // The last free place.
    expect(await draft((key) => [met(key)])).toEqual({ count: 1 })

    const before = await requests()
    const { provider, sent } = answering((key) => [met(key)])

    const again = () =>
      refused(
        draftSlides({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, toolId: SLIDES },
          provider,
        })
      )

    expect(await again()).toBe("Use at most 40 slides.")

    // Full by its own rows, with nothing that waits.
    await decide(answerRejectDraft)
    await save([...rows, { heading: "Slide 39" }])
    expect(await again()).toBe("Use at most 40 slides.")
    expect(sent).toEqual([])
    expect(await requests()).toBe(before)
  })

  it("says that the slides are being drafted already", async () => {
    let second = ""

    await draftSlides({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: SLIDES },
      provider: {
        model: "fake",
        ask: async ({ schema }) => {
          second = await refused(draft(() => [], team.esi))

          return {
            answer: readAnswer(schema, '{"slides":[]}'),
            tokens: { tokensIn: 0, tokensOut: 0 },
          }
        },
      },
    })

    expect(second).toBe(
      "The slides are being drafted already. Try again in a moment."
    )
  })

  it("needs approved work, a student and the plan", async () => {
    for (const actor of [
      team.lecturer,
      await world.addPersonAs(team, "Observer"),
    ]) {
      expect(await refused(draft((key) => [met(key)], actor))).not.toBe(
        NOT_REFUSED
      )
    }

    await database.delete(toolRecords).where(eq(toolRecords.projectId, team.id))
    expect(await refused(draft(() => []))).toBe(
      "There is no approved work to draft from yet."
    )

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    expect(await refused(draft(() => []))).toContain("does not include AI help")
    expect(await storedOn(team, SLIDES)).toEqual([])
  })

  it("says which failed test no slide mentions after a thesis-only pass", async () => {
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02F",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      decidedBy: team.lecturer,
      decidedAt: NOW,
      decision: "approved",
      result: "tests_failed",
      resultFound: {
        screen: { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" },
        found: "1 test failed",
      },
      isThesisOnly: true,
      thesisOnlyReason: "No time left.",
      checkResults: [],
      limitValues: {},
      asksThesisOnly: true,
      failedTests: [
        {
          id: "TST-06",
          name: "Washdown seal",
          kind: "Performance",
          needed: "No ingress",
          found: "Minor drip",
          why: "Gasket lip pinched",
          next: "Replace gasket",
          screen: { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" },
        },
      ],
    })

    await draft((key) => [met(key)])
    expect((await box())?.notMentioned).toEqual(["TST-06"])

    await draft((key) => [
      slide("What failed", [
        { text: "Minor drip at the seal", sources: [key("P6.3 TST-06")] },
      ]),
    ])
    expect((await box())?.notMentioned).toEqual([])
  })
})

describe("deciding a drafted slide", () => {
  it("puts it at the end, in place of an empty first row, with its part and sources", async () => {
    await draft((key) => [
      met(key),
      slide("The emergency stop works", [
        {
          text: "Drum at rest in 2.3 s, at most 3 s allowed",
          sources: [key("P6.3 TST-04"), key("P1.6 DS-010")],
        },
      ]),
    ])
    await save([{}])

    expect(await decide(answerAcceptDraft)).toEqual({ status: "saved" })
    expect(await decide(answerAcceptDraft, team.esi, 1)).toEqual({
      status: "saved",
    })
    expect(await sheet()).toMatchObject([
      {
        heading: MET,
        part: TESTS,
        sources: "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022",
      },
      {
        heading: "The emergency stop works",
        part: undefined,
        sources: "P6.3 TST-04; P1.6 DS-010",
      },
    ])
    expect(await box()).toBeUndefined()
  })

  it("is only for a student, while others see it, an observer not", async () => {
    await draft((key) => [met(key)])

    const observer = await world.addPersonAs(team, "Observer")
    const mentor = await world.addPersonAs(team, "Mentor")

    for (const actor of [team.lecturer, observer, mentor]) {
      for (const answer of [answerAcceptDraft, answerRejectDraft]) {
        expect(await decide(answer, actor)).toMatchObject({
          status: "refused",
        })
      }
    }

    expect(await box(observer)).toBeUndefined()

    for (const actor of [team.lecturer, mentor]) {
      expect(await box(actor)).toMatchObject({ mayDecide: false })
    }

    expect(await sheet()).toEqual([])
  })

  it("is refused once the source changed, the heading is there or the table is full", async () => {
    await draft((key) => [met(key)])

    const refusal = async () => {
      const answer = await decide(answerAcceptDraft)

      return answer.status === "refused" ? answer.message : NOT_REFUSED
    }

    await save([{ heading: MET.toUpperCase() }])
    expect(await refusal()).toBe("This is there already.")
    expect((await box())?.suggestions[0]?.stop).toBe("This is there already.")

    await save(
      Array.from({ length: 40 }, (_, at) => ({ heading: `Slide ${at}` }))
    )
    expect(await refusal()).toBe("Use at most 40 slides.")

    await save([])

    const spec = await recordOf(team, MASTER_SPEC)
    const rows = tableOf(spec!.payload, "specifications")

    await world.putAnswers(team, MASTER_SPEC, {
      ...spec!.payload,
      specifications: rows.map((row) =>
        row.specId === "DS-022" || Object.values(row).includes("DS-022")
          ? { ...row, targetValue: 93, target: 93 }
          : row
      ),
    })
    expect(await refusal()).toBe("The approved work changed since.")
    expect(await decide(answerRejectDraft)).toEqual({ status: "saved" })
  })
})

describe("the PDF of the slides", () => {
  beforeEach(() =>
    save([
      {
        heading: "What the machine must do",
        points: "Peel and grate\nKeep hands safe",
        approved: SPEC,
        sources: "P1.6",
        say: "Secret words for the speaker",
      },
      { heading: "Gone", points: "One", approved: "02A-P1.6:gone" },
    ])
  )

  it("has a page before the slides, and neither what to say nor what waits", async () => {
    await draft((key) => [met(key)])

    const { fileName, content: made } = await slidesPdf({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
      now: NOW,
    })

    const pages = await readPdf(made)
    const all = pages.map(({ text }) => text).join(" ")

    expect(fileName).toBe("Defence slides - Peeler of Adum.pdf")
    expect(pages).toHaveLength(3)
    expect(pages[0]!.text).toContain("Project leader Kwaku")
    expect(pages[0]!.text).toContain("Draft, ")
    expect(pages[1]!.text).toMatch(/The first \d+ of \d+ rows\./)
    expect(pages[2]!.text).toBe("Gone • One Peeler of Adum 2")
    expect(all).not.toContain("Secret words")
    expect(all).not.toContain(MET)

    const { content: printed } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: (await recordOf(team, SLIDES))!.id },
    })

    expect(JSON.stringify(printed)).toContain("Secret words")
    expect(printed.title).toBe("Defence slides")
  })

  it("is for everyone with a role, and for nobody else", async () => {
    for (const actor of [
      team.kwaku,
      team.lecturer,
      await world.addPersonAs(team, "Observer"),
      await world.addPersonAs(team, "Mentor"),
    ]) {
      expect(await readAs(actor)).toBe(NOT_REFUSED)
    }

    // The project's client, and staff who are not on it.
    await database
      .insert(projectClients)
      .values({ projectId: team.id, personId: team.akua })
    expect(await readAs(team.akua)).toBe(NOT_FOUND)
    expect(await readAs(team.ama)).toBe(NOT_FOUND)
  })

  it("is not there without a slide", async () => {
    await save([{}])
    expect(await readAs(team.kwaku)).toBe(NOT_FOUND)
  })

  it("has the watermark of the thesis, until its clean copy is unlocked", async () => {
    await world.setWorkspace(team.workspace, {
      plan: "academy_free",
      ownLimits: { pdfWithoutWatermark: true },
    })
    expect((await content()).look.watermark).toBe("IMHOGEN ACADEMY FREE")

    await database
      .update(projectDetails)
      .set({ cleanCopyUnlockedAt: NOW })
      .where(eq(projectDetails.projectId, team.id))
    expect((await content()).look.watermark).toBeUndefined()
  })
})

describe("a phase with an optional screen", () => {
  it("says nothing of it, on its page, in its completeness check and on Work", async () => {
    const mentions = async () => {
      const at = { projectId: team.id }
      const late = new Date("2030-01-01")

      return JSON.stringify([
        await lastPhase(),
        await readCompleteness({
          ctx: ctx(team.kwaku),
          input: { ...at, workbook: "02G" },
        }),
        await readProjectWork({ ctx: ctx(team.kwaku), input: at, now: late }),
      ])
    }

    const before = await mentions()

    expect(before).toContain("02G-CH-01")
    expect(before).not.toContain("Defence slides")
    expect(before).not.toContain("SLIDES")

    // Also with everything wrong that can be.
    await save([{ points: "p".repeat(200) }])
    expect(await mentions()).not.toContain("SLIDES")
  })

  it("keeps its signatures when a slide is saved, is submitted without it, and can be written again once sent back", async () => {
    await fillPhase()
    await signAll()

    const { version } = await lastPhase()

    await save([{ heading: "One", points: "First" }])
    await draft((key) => [met(key)])

    const signed = await lastPhase()

    expect(signed.version).toBe(version)

    await submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    // What waited lapsed, nobody writes, and everyone reads.
    expect((await storedOn(team, SLIDES))[0]!.state).toBe("lapsed")
    expect(await refused(save([{ heading: "Two" }]))).not.toBe(NOT_REFUSED)
    expect((await recordOf(team, SLIDES))!.state).toBe("draft")

    for (const actor of [team.kwaku, team.lecturer]) {
      const shown = await readShownScreen({
        ctx: ctx(actor),
        input: { projectId: team.id, toolId: SLIDES },
      })

      expect(shown).toMatchObject({ screen: { can: { write: false } } })
      expect(await readAs(actor)).toBe(NOT_REFUSED)
    }

    const { waitingId } = await lastPhase(team.lecturer)

    await sendBackPhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        workbook: "02G",
        submissionId: waitingId!,
        reason: "Show the seal.",
      },
    })
    expect(await refused(save([{ heading: "Two" }]))).toBe(NOT_REFUSED)
  })

  it("is approved without it, stays a draft that only reads, and is in no version kept", async () => {
    const at = { projectId: team.id, workbook: "02G" } as const

    await fillPhase()
    await save([{ heading: "One", points: "First" }])
    await signAll()
    await submitPhase({ ctx: ctx(team.kwaku), input: at })

    const { waitingId } = await lastPhase(team.lecturer)

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { ...at, submissionId: waitingId! },
    })

    expect((await lastPhase()).state).toBe("approved")

    // Never approved itself: a draft that everyone reads and nobody writes.
    expect((await recordOf(team, SLIDES))!.state).toBe("draft")
    expect(await refused(save([{ heading: "Two" }]))).not.toBe(NOT_REFUSED)

    for (const actor of [team.kwaku, team.lecturer]) {
      expect(await readAs(actor)).toBe(NOT_REFUSED)
    }

    expect((await recordOf(team, PARITY_INDEX))!.state).toBe("locked")

    // The records that an earlier version would keep.
    const records = await recordsOf(database, { ...at, track: "AC-PD" })
    const screens = records.map(({ toolId }) => toolId)

    expect(screens).toContain(PARITY_INDEX)
    expect(screens).not.toContain(SLIDES)

    // No change of the last phase can be asked for, so no later version can name it.
    expect(
      await refused(
        askForChange({
          ctx: ctx(team.kwaku),
          input: {
            ...at,
            reason: "The seal was replaced.",
            screens: [PARITY_INDEX],
            affectedIds: "",
          },
        })
      )
    ).toBe("This project has its final approval, so it cannot change.")
  })
})
