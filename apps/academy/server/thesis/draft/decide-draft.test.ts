import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, asc, eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import "@/lib/tools"

import {
  aiRequests,
  auditLog,
  personProjectRoles,
  phaseChangeRequests,
  phaseSubmissions,
  phaseVersions,
  supervisorRequests,
  toolRecords,
} from "@/db/schema"
import { sectionsOf } from "@/lib/chapter-problems"
import { isOpenPhase } from "@/lib/project-work"
import { MOST_PARTS, PARTS_COLUMN } from "@/lib/offered-work"
import { passingParityAnswers } from "@/lib/parity-index"
import {
  CONCEPT_SYNTHESIS,
  PARITY_INDEX,
  PORTFOLIO_LOCK,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import { samplePrototypePhase } from "@/samples/prototype"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { screenAiRights } from "@/server/ai-check/access"
import { sendBackPhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { type Team } from "@/server/phases/testing"
import {
  passingLockAnswers,
  tickReleases,
} from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"
import { readChapterReview } from "@/server/thesis/read-review"
import { readThesis } from "@/server/thesis/read-thesis"
import {
  approveChapter,
  handOverChapter,
} from "@/server/thesis/review-chapter"

import {
  answerAcceptDraft,
  answerRejectDraft,
} from "./answer-draft-decision"
import type { AiChapter } from "./chapter-schema"
import {
  acceptDraftSection,
  rejectDraftSection,
  withAcceptedSection,
} from "./decide-draft"
import { draftChapter } from "./draft-chapter"
import { readDraftSuggestions } from "./read-draft-suggestions"
import {
  createDraftWorld,
  keyIn,
  materialIn,
  oneSection,
  type Route,
} from "./testing-draft"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const world = createDraftWorld()

const { database, ctx, ai } = world

const CH08 = "02G-CH-08"

const CH09 = "02G-CH-09"

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const providerFrom = (build: (text: string) => AiChapter): AiProvider => ({
  model: "fake",
  async ask({ text, schema }) {
    return {
      answer: readAnswer(schema, JSON.stringify(build(text))),
      tokens: { tokensIn: 120, tokensOut: 30 },
    }
  },
})

async function draftWith(
  t: Team,
  toolId: string,
  build: (text: string) => AiChapter
) {
  return draftChapter({
    ctx: ctx(t.kwaku),
    input: { projectId: t.id, toolId },
    provider: providerFrom(build),
  })
}

async function draftTwoOnCh08(t = team) {
  await draftWith(t, CH08, (text) => ({
    sections: [
      oneSection(
        "Tests against the specification",
        "Peeling efficiency was 94.2%, against a target of at least 92%.",
        [keyIn(text, "P6.3 TST-01"), keyIn(text, "P1.6 DS-022")],
        ["02F-P6.3:tests"]
      ),
      oneSection(
        "Emergency stop",
        "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s.",
        [keyIn(text, "P6.3 TST-04"), keyIn(text, "P1.6 DS-010")]
      ),
    ],
  }))

  return world.storedOn(t, CH08)
}

async function standingOf(actor: string, toolId = CH08) {
  const shown = await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId },
  })

  return shown?.version ? undefined : shown?.standing.state
}

// As the page of the chapter reads it, with the phase as it stands.
async function readBox(actor: string, toolId = CH08) {
  const t = team

  const opened = await openProject({
    ctx: ctx(actor),
    input: { projectId: t.id },
  })

  const record = await world.recordOf(t, toolId)

  return readDraftSuggestions({
    database,
    actor,
    opened,
    toolId,
    recordId: record?.id,
    payload: record?.payload,
    isPhaseOpen: isOpenPhase((await standingOf(actor, toolId))!),
  })
}

async function decisionLogs(recordId: string) {
  return database
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.recordId, recordId),
        like(auditLog.field, "suggestions.%")
      )
    )
    .orderBy(asc(auditLog.createdAt))
}

async function saveChapter(
  t: Team,
  toolId: string,
  values: JsonObject
) {
  const existing = await world.recordOf(t, toolId)

  await saveScreen({
    ctx: ctx(t.kwaku),
    input: {
      projectId: t.id,
      toolId,
      values,
      expectedUpdatedAt: existing?.updatedAt,
    },
  })
}

async function prepareLastPhase(t = team) {
  await database
    .insert(personProjectRoles)
    .values([
      { personId: t.abena, projectId: t.id, role: "CA" },
      { personId: t.esi, projectId: t.id, role: "TE" },
    ])
    .onConflictDoNothing()

  // Remove the partial P2 record from testing-draft so QA-01 has no incomplete P2 audit.
  await database
    .delete(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, t.id),
        eq(toolRecords.toolId, CONCEPT_SYNTHESIS)
      )
    )

  await saveChapter(
    t,
    PARITY_INDEX,
    passingParityAnswers(await approvedWorkForLastPhase(database, { id: t.id }))
  )
  await saveChapter(
    t,
    PORTFOLIO_LOCK,
    await passingLockAnswers(database, { projectId: t.id, by: t.kwaku })
  )

  for (const id of [
    "CH-01",
    "CH-02",
    "CH-03",
    "CH-04",
    "CH-05",
    "CH-06",
    "CH-07",
    "CH-08",
    "CH-09",
    "CH-10",
  ]) {
    const toolId = `02G-${id}`
    const offered = await offeredTo(database, t.id, toolId)
    const firstPart = offered?.needsPart ? offered.parts[0] : undefined

    await saveChapter(t, toolId, {
      sections: [
        {
          heading: "Summary",
          text: "Complete section text.",
          ...(firstPart && { [PARTS_COLUMN]: firstPart }),
        },
      ],
      pages: 2,
    })
    await handOverChapter({
      ctx: ctx(t.kwaku),
      input: { projectId: t.id, toolId },
    })

    const review = await readChapterReview({
      ctx: ctx(t.lecturer),
      input: { projectId: t.id, toolId },
    })

    await approveChapter({
      ctx: ctx(t.lecturer),
      input: {
        projectId: t.id,
        toolId,
        hash: review!.hash!,
        seen: review!.review!,
      },
    })
  }

  await tickReleases(database, {
    projectId: t.id,
    workbook: "02G",
    by: t.kwaku,
    at: NOW,
  })
}

async function signFor(actor: string, role: string, workbook = "02G") {
  const phase = await readPhase({
    ctx: ctx(actor),
    input: { projectId: team.id, workbook },
  })

  await signPhase({
    ctx: ctx(actor),
    input: {
      projectId: team.id,
      workbook,
      role,
      version: phase.version,
      comment: "Checked.",
    },
  })
}

describe("withAcceptedSection", () => {
  it("replaces an empty first row and leaves out picks no longer offered", () => {
    const next = withAcceptedSection(
      { sections: [{ heading: "", text: "" }], pages: 4 },
      {
        rowId: null,
        cells: {
          heading: "Tests",
          text: "Measured 94.2%.",
          [PARTS_COLUMN]: "02F-P6.3:tests, 02F-P6.3:gone",
        },
      },
      new Set(["02F-P6.3:tests"])
    )

    expect(next).toEqual({
      pages: 4,
      sections: [
        {
          heading: "Tests",
          text: "Measured 94.2%.",
          [PARTS_COLUMN]: "02F-P6.3:tests",
        },
      ],
    })
  })

  it("drops an empty first row even when another section follows it, and adds the new section at the end", () => {
    const next = withAcceptedSection(
      {
        sections: [
          { heading: "", text: "" },
          { heading: "Existing", text: "Written by hand." },
        ],
      },
      {
        rowId: null,
        cells: {
          heading: "Drafted",
          text: "Measured 94.2%.",
          [PARTS_COLUMN]: "",
        },
      },
      new Set()
    )

    expect(next).toEqual({
      sections: [
        { heading: "Existing", text: "Written by hand." },
        { heading: "Drafted", text: "Measured 94.2%." },
      ],
    })
  })

  it("fills an empty target section, keeps picture and caption, and caps picks at ten", () => {
    const existingPicks = Array.from(
      { length: 9 },
      (_, index) => `02F-P6.1:p${index + 1}`
    )

    const offered = new Set([
      ...existingPicks,
      "02F-P6.3:tests",
      "02F-P6.3:extra",
    ])

    const next = withAcceptedSection(
      {
        sections: [
          {
            heading: "Emergency stop",
            text: "",
            [PARTS_COLUMN]: existingPicks.join(", "),
            picture: { fileId: "pic-1", name: "stop.png" },
            caption: "Emergency stop button",
          },
        ],
      },
      {
        rowId: "Emergency stop",
        cells: {
          heading: "Emergency stop",
          text: "Stopped in 2.3 s.",
          [PARTS_COLUMN]: "02F-P6.3:tests, 02F-P6.3:extra",
        },
      },
      offered
    )

    const [section] = sectionsOf(next)

    expect(section?.heading).toBe("Emergency stop")
    expect(section?.text).toBe("Stopped in 2.3 s.")
    expect(section?.caption).toBe("Emergency stop button")
    expect(section?.picks).toHaveLength(MOST_PARTS)
    expect(section?.picks).toContain("02F-P6.3:tests")
    expect(section?.picks).not.toContain("02F-P6.3:extra")
  })
})

describe("accepting and rejecting drafted sections", () => {
  it("adds a new section, fills an empty section, updates Review count and persists after editing or removing", async () => {
    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: CH08,
        values: {
          sections: [
            {
              heading: "Emergency stop",
              caption: "Guard interlock",
            },
          ],
          pages: 5,
        },
      },
    })

    const [first, second] = await draftTwoOnCh08()

    // Waiting sections are not in the thesis or Review count yet.
    const beforeThesis = await readThesis({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(
      beforeThesis.chapters.find(({ toolId }) => toolId === CH08)?.sections
    ).toMatchObject([{ heading: "Emergency stop", text: "" }])

    const reviewBefore = await readChapterReview({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(reviewBefore?.draftedSections).toBe(0)

    // Accept the new section.
    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: first!.id },
    })

    const afterFirst = await world.recordOf(team, CH08)

    expect(sectionsOf(afterFirst?.payload)).toMatchObject([
      { heading: "Emergency stop", text: "", caption: "Guard interlock" },
      {
        heading: "Tests against the specification",
        text: "Peeling efficiency was 94.2%, against a target of at least 92%. (P6.3 TST-01; P1.6 DS-022)",
        picks: ["02F-P6.3:tests"],
      },
    ])
    expect(afterFirst?.payload.pages).toBe(5)

    // Accept the text-for-a-section entry -> fills Emergency stop, adds no row, keeps caption.
    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: second!.id },
    })

    const afterSecond = await world.recordOf(team, CH08)

    expect(sectionsOf(afterSecond?.payload)).toHaveLength(2)
    expect(sectionsOf(afterSecond?.payload)[0]).toMatchObject({
      heading: "Emergency stop",
      text: "After the emergency stop the drum came to rest in 2.3 s. The specification allows at most 3 s. (P6.3 TST-04; P1.6 DS-010)",
      caption: "Guard interlock",
    })

    // Now in thesis, and Review shows 2 sections to both student and supervisor.
    const afterThesis = await readThesis({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(
      afterThesis.chapters.find(({ toolId }) => toolId === CH08)?.sections
    ).toHaveLength(2)

    const reviewAfter = await readChapterReview({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(reviewAfter?.draftedSections).toBe(2)

    // Editing or removing the accepted sections keeps the Drafted with AI count at 2.
    await saveChapter(team, CH08, {
      sections: [{ heading: "Rewritten", text: "Own words." }],
    })

    const reviewAfterEdit = await readChapterReview({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(reviewAfterEdit?.draftedSections).toBe(2)

    // Audit log has one line per decision on the chapter's record.
    const logs = await decisionLogs(afterSecond!.id)

    expect(logs).toMatchObject([
      {
        actorId: team.kwaku,
        field: `suggestions.${first!.id}`,
        oldValue: "pending",
        newValue: { state: "accepted", row: "Tests against the specification" },
      },
      {
        actorId: team.kwaku,
        field: `suggestions.${second!.id}`,
        oldValue: "pending",
        newValue: { state: "accepted", row: "Emergency stop" },
      },
    ])
  })

  it("rejecting changes nothing, writes an audit line, and prevents re-drafting the same heading and text", async () => {
    const [first, second] = await draftTwoOnCh08()
    const before = await world.recordOf(team, CH08)

    await rejectDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: first!.id },
    })

    const after = await world.recordOf(team, CH08)

    expect(after?.payload).toEqual(before?.payload)

    const review = await readChapterReview({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(review?.draftedSections).toBe(0)

    const logs = await decisionLogs(before!.id)

    expect(logs).toMatchObject([
      {
        actorId: team.kwaku,
        field: `suggestions.${first!.id}`,
        oldValue: "pending",
        newValue: "rejected",
      },
    ])

    // Accepting one and rejecting one gives 1 section in Review.
    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: second!.id },
    })
    expect(
      (
        await readChapterReview({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, toolId: CH08 },
        })
      )?.draftedSections
    ).toBe(1)

    // Asking again for the rejected section produces nothing.
    expect(
      await draftWith(team, CH08, (text) => ({
        sections: [
          oneSection(
            "Tests against the specification",
            "Peeling efficiency was 94.2%, against a target of at least 92%.",
            [keyIn(text, "P6.3 TST-01"), keyIn(text, "P1.6 DS-022")],
            ["02F-P6.3:tests"]
          ),
        ],
      }))
    ).toEqual({ count: 0 })
  })

  it("refuses all three reasons a section can no longer be accepted, including TST-01 changed vs TST-04 unchanged", async () => {
    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: CH08,
        values: { sections: [{ heading: "Emergency stop" }] },
      },
    })

    const [first, second] = await draftTwoOnCh08()

    // Reason 1: P6 is approved again with 93.8 for TST-01.
    // Section naming TST-01 can only be rejected; section naming TST-04 alone can still be accepted.
    const [, testValues] = samplePrototypePhase().find(
      ([toolId]) => toolId === TEST_VS_SPEC
    )!

    // SAFETY: sample prototype fixture holds the tests table.
    const tests = (testValues.tests as JsonObject[]).map((row) =>
      row.spec === "DS-022" ? { ...row, measured: 93.8 } : row
    )

    await world.putAnswers(team, TEST_VS_SPEC, { ...testValues, tests })

    const { box: afterP6Change } = await readBox(team.kwaku)

    expect(afterP6Change?.suggestions[0]?.stop).toBe(
      "The approved work changed since."
    )
    expect(afterP6Change?.suggestions[1]?.stop).toBeUndefined()

    await expect(
      acceptDraftSection({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: CH08, suggestionId: first!.id },
      })
    ).rejects.toThrow("The approved work changed since.")

    // Reason 3: Empty section renamed -> "This row was changed since."
    await saveChapter(team, CH08, {
      sections: [{ heading: "Emergency brake" }],
    })

    expect((await readBox(team.kwaku)).box?.suggestions[1]?.stop).toBe(
      "This row was changed since."
    )
    await expect(
      acceptDraftSection({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: CH08, suggestionId: second!.id },
      })
    ).rejects.toThrow("This row was changed since.")

    // Reason 2: Heading (different case and extra spaces) now stands with text -> "This is there already."
    await saveChapter(team, CH08, {
      sections: [
        {
          heading: "  EMERGENCY   stop ",
          text: "Already written by hand.",
        },
      ],
    })

    expect((await readBox(team.kwaku)).box?.suggestions[1]?.stop).toBe(
      "This is there already."
    )
    await expect(
      acceptDraftSection({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: CH08, suggestionId: second!.id },
      })
    ).rejects.toThrow("This is there already.")

    // Restore empty Emergency stop -> TST-04 section can still be accepted!
    await saveChapter(team, CH08, {
      sections: [{ heading: "Emergency stop" }],
    })

    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: second!.id },
    })

    const saved = await world.recordOf(team, CH08)

    expect(sectionsOf(saved?.payload)[0]?.text).toContain("2.3 s")
  })

  it("shows Not mentioned for TST-06 after a thesis-only pass and Not read when parts were cut", async () => {
    // Record a thesis-only submission on P6 (02F) with TST-06 failed.
    await world.putPhase(team, "02F", "approved")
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
      thesisOnlyReason: "Gasket replacement scheduled after semester.",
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

    // Draft conclusions with two sections: one uses TST-01 (no TST-06), one uses TST-06.
    await draftWith(team, CH09, (text) => ({
      sections: [
        oneSection("Specification summary", "Peeling efficiency was 94.2%.", [
          keyIn(text, "P6.3 TST-01"),
        ]),
        oneSection(
          "Washdown limitation",
          "TST-06 had a minor drip because the gasket lip pinched.",
          [keyIn(text, "P6.3 TST-06")]
        ),
      ],
    }))

    const [summary, washdown] = await world.storedOn(team, CH09)

    // Both waiting: TST-06 IS mentioned -> notMentioned is empty.
    expect((await readBox(team.kwaku, CH09)).box?.notMentioned).toEqual([])

    // Accepting the washdown section from the same request keeps TST-06 mentioned while summary waits.
    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH09, suggestionId: washdown!.id },
    })
    expect((await readBox(team.kwaku, CH09)).box?.notMentioned).toEqual([])

    // Mark notRead on the request to verify the box surfaces it.
    await database
      .update(aiRequests)
      .set({ notRead: ["P5.1 Master BOM: Parts list"] })
      .where(eq(aiRequests.id, summary!.requestId))

    expect((await readBox(team.kwaku, CH09)).box?.notRead).toEqual([
      "P5.1 Master BOM: Parts list",
    ])

    // Reject summary and draft a new request that does NOT use TST-06 -> Not mentioned: TST-06.
    await rejectDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH09, suggestionId: summary!.id },
    })

    await draftWith(team, CH09, (text) => ({
      sections: [
        oneSection("Throughput summary", "Throughput reached 168 kg/hr.", [
          keyIn(text, "P6.3 TST-02"),
        ]),
      ],
    }))

    expect((await readBox(team.kwaku, CH09)).box?.notMentioned).toEqual([
      "TST-06",
    ])
  })

  it("ends a chapter hand-over and phase signatures on Accept, but waiting sections end neither", async () => {
    await prepareLastPhase()
    await signFor(team.kwaku, "PL")

    const beforePhase = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    expect(beforePhase.signOffs[0]?.decision).toBe("Approved")
    expect(beforePhase.signOffs[0]?.isChanged).toBe(false)

    // Drafting (waiting sections) ends NEITHER approval NOR hand-over NOR signature.
    const [first] = await draftTwoOnCh08()

    const reviewWhileWaiting = await readChapterReview({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(reviewWhileWaiting?.status).toBe("ready")
    expect(reviewWhileWaiting?.review).toBe("approved")

    const phaseWhileWaiting = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    expect(phaseWhileWaiting.signOffs[0]?.decision).toBe("Approved")
    expect(phaseWhileWaiting.signOffs[0]?.isChanged).toBe(false)

    // Accepting ends hand-over/approval and invalidates student signatures.
    await acceptDraftSection({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: CH08, suggestionId: first!.id },
    })

    const reviewAfterAccept = await readChapterReview({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: CH08 },
    })

    expect(reviewAfterAccept?.status).toBe("drafting")

    const phaseAfterAccept = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    expect(phaseAfterAccept.signOffs[0]?.decision).toBe("Pending")
    expect(phaseAfterAccept.signOffs[0]?.isChanged).toBe(true)
  })

  it("handles concurrent Accept by two students once, and ignores browser-supplied text", async () => {
    const [first] = await draftTwoOnCh08()

    const tampered = {
      projectId: team.id,
      toolId: CH08,
      suggestionId: first!.id,
      text: "Injected text",
      heading: "Injected",
    }

    const results = await Promise.all([
      answerAcceptDraft(ctx(team.kwaku), tampered),
      answerAcceptDraft(ctx(team.esi), {
        projectId: team.id,
        toolId: CH08,
        suggestionId: first!.id,
      }),
    ])

    expect(results.filter(({ status }) => status === "saved")).toHaveLength(1)
    expect(results.filter(({ status }) => status === "refused")).toEqual([
      { status: "refused", message: "Someone already decided this suggestion." },
    ])

    const saved = await world.recordOf(team, CH08)
    const sections = sectionsOf(saved?.payload)

    expect(sections).toHaveLength(1)
    expect(sections[0]?.heading).toBe("Tests against the specification")
    expect(sections[0]?.text).not.toContain("Injected")
  })

  it("enforces role access, refuses direct calls by non-students, and allows deciding after plan ends", async () => {
    const [first, second] = await draftTwoOnCh08()
    const observer = await world.addPersonAs(team, "Observer")
    const coSup = await world.addPersonAs(team, "CoSupervisor")
    const mentor = await world.addPersonAs(team, "Mentor")

    // Visibility matrix:
    expect((await readBox(team.kwaku)).box?.mayDecide).toBe(true)
    expect((await readBox(team.lecturer)).box?.mayDecide).toBe(false)
    expect((await readBox(coSup)).box?.mayDecide).toBe(false)
    expect((await readBox(mentor)).box?.mayDecide).toBe(false)
    expect((await readBox(observer)).box).toBeUndefined()

    // Unconfirmed supervisor sees no box.
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not confirmed" })
      .where(eq(supervisorRequests.projectId, team.id))

    expect((await readBox(team.lecturer)).box).toBeUndefined()

    // Direct calls refused for supervisor, observer and outsider (akua).
    for (const [actor, expected] of [
      [team.lecturer, "Only a student on the project can do this."],
      [observer, "Only a student on the project can do this."],
      [team.akua, "Page not found"],
    ] as const) {
      expect(
        await answerAcceptDraft(ctx(actor), {
          projectId: team.id,
          toolId: CH08,
          suggestionId: first!.id,
        })
      ).toEqual({ status: "refused", message: expected })

      expect(
        await answerRejectDraft(ctx(actor), {
          projectId: team.id,
          toolId: CH08,
          suggestionId: first!.id,
        })
      ).toEqual({ status: "refused", message: expected })
    }

    // Plan ended -> waiting sections can still be accepted and rejected while phase is open.
    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    expect(
      await answerAcceptDraft(ctx(team.kwaku), {
        projectId: team.id,
        toolId: CH08,
        suggestionId: first!.id,
      })
    ).toEqual({ status: "saved" })

    expect(
      await answerRejectDraft(ctx(team.kwaku), {
        projectId: team.id,
        toolId: CH08,
        suggestionId: second!.id,
      })
    ).toEqual({ status: "saved" })
  })

  // A new draft can be asked for, seen and decided in the state the phase is in now.
  async function draftsAgain() {
    expect((await readBox(team.kwaku)).box).toBeUndefined()

    const { roles } = await openProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(
      await screenAiRights(database, {
        projectId: team.id,
        actor: team.kwaku,
        roles,
        isPhaseOpen: isOpenPhase((await standingOf(team.kwaku))!),
        isProjectActive: true,
        hasRules: true,
      })
    ).toEqual({ maySee: true, mayDecide: true, mayAsk: true })

    expect(
      await draftWith(team, CH08, (text) => ({
        sections: [
          oneSection(
            "Throughput",
            "The grater handled 168 kg/hr, against a target of at least 150 kg/hr.",
            [keyIn(text, "P6.3 TST-02"), keyIn(text, "P1.6 DS-001")]
          ),
        ],
      }))
    ).toEqual({ count: 1 })

    const { box } = await readBox(team.kwaku)

    expect(box).toMatchObject({
      mayDecide: true,
      suggestions: [{ heading: "Throughput", stop: undefined }],
    })
    expect((await readBox(team.lecturer)).box).toMatchObject({
      mayDecide: false,
      suggestions: [{ heading: "Throughput" }],
    })
    expect(
      await answerAcceptDraft(ctx(team.kwaku), {
        projectId: team.id,
        toolId: CH08,
        suggestionId: box!.suggestions[0]!.id,
      })
    ).toEqual({ status: "saved" })
  }

  it("submits the phase with waiting sections, lapses them with audit lines, and hides them when sent back", async () => {
    await prepareLastPhase()

    const [first, second] = await draftTwoOnCh08()

    await signFor(team.kwaku, "PL")
    await signFor(team.esi, "DE")
    await signFor(team.abena, "CA")

    await submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    const storedAfter = await world.storedOn(team, CH08)

    expect(storedAfter.map(({ state }) => state)).toEqual(["lapsed", "lapsed"])
    expect((await readBox(team.kwaku, CH08)).box).toBeUndefined()

    const record = await world.recordOf(team, CH08)
    const logs = await decisionLogs(record!.id)

    expect(logs).toHaveLength(2)

    for (const id of [first!.id, second!.id]) {
      expect(logs.find(({ field }) => field === `suggestions.${id}`)).toMatchObject({
        actorId: team.kwaku,
        field: `suggestions.${id}`,
        oldValue: "pending",
        newValue: "lapsed",
      })
    }

    const inReview = await readPhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02G" },
    })

    await sendBackPhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        workbook: "02G",
        submissionId: inReview.waitingId!,
        reason: "Update abstract.",
      },
    })

    expect(await standingOf(team.kwaku)).toBe("sent_back")
    await draftsAgain()
  })

  it("drafts, shows and accepts a section in a last phase that is open for a change", async () => {
    // The final approval closes a project, so no step of the app leads here. The page
    // knows the state all the same.
    const at = { projectId: team.id, workbook: "02G" as const }
    const approved = new Date(NOW.getTime() - 60_000)

    const [submission] = await database
      .insert(phaseSubmissions)
      .values({
        ...at,
        submittedBy: team.kwaku,
        submittedAt: approved,
        decision: "approved",
        decidedBy: team.lecturer,
        decidedAt: approved,
        checkResults: [],
        limitValues: {},
      })
      .returning()

    const [version] = await database
      .insert(phaseVersions)
      .values({
        ...at,
        number: 1,
        submissionId: submission!.id,
        keptAt: approved,
      })
      .returning()

    await database.insert(phaseChangeRequests).values({
      ...at,
      reason: "Throughput is missing",
      screens: [CH08],
      requestedBy: team.kwaku,
      requestedAt: approved,
      status: "approved",
      decidedBy: team.lecturer,
      decidedAt: NOW,
      replacesVersionId: version!.id,
    })

    expect(await standingOf(team.kwaku)).toBe("open_for_change")
    await draftsAgain()
  })

  it("leaves the chapter unchanged when the AI fails", async () => {
    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: CH08,
        values: { sections: [{ heading: "Original", text: "Kept text." }] },
      },
    })

    ai.fails("timeout")
    await expect(world.askDraft(team, team.kwaku, CH08)).rejects.toThrow(
      "The draft could not be made. Try again."
    )

    const saved = await world.recordOf(team, CH08)

    expect(sectionsOf(saved?.payload)).toMatchObject([
      { heading: "Original", text: "Kept text." },
    ])
  })

  it.each<[Route, string]>([
    ["AC-PR-A", "03H-CH-02"],
    ["AC-RD", "04H-CH-02"],
  ])(
    "drafts and accepts a chapter section on route %s (%s)",
    async (route, toolId) => {
      const routeTeam = await world.begin(route)

      expect(
        await draftWith(routeTeam, toolId, (text) => {
          const { parts } = materialIn(text)
          const part = parts.find(({ rows }) => rows.length > 0)!
          const row = part.rows[0]!
          const [first] = row.says

          return {
            sections: [
              oneSection(
                "Approved summary",
                `${first![0]}: ${first![1]}.`,
                [row.key],
                [part.code]
              ),
            ],
          }
        })
      ).toEqual({ count: 1 })

      const [suggestion] = await world.storedOn(routeTeam, toolId)

      await acceptDraftSection({
        ctx: ctx(routeTeam.kwaku),
        input: {
          projectId: routeTeam.id,
          toolId,
          suggestionId: suggestion!.id,
        },
      })

      const saved = await world.recordOf(routeTeam, toolId)

      expect(sectionsOf(saved?.payload)).toHaveLength(1)
      expect(sectionsOf(saved?.payload)[0]?.heading).toBe("Approved summary")
    }
  )
})
