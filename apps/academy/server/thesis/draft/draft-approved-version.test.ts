import { eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import "@/lib/tools"

import { chapterReviews, phaseSignatures, toolRecords } from "@/db/schema"
import { BELIEVE_AND_PUGH } from "@/lib/tool-id"
import { createFakeAi } from "@/server/ai/fake"
import { at } from "@/server/phases/testing-marks"
import type { Team } from "@/server/phases/testing"
import {
  createTestsWorld,
  NEXT,
  results,
  WHY,
} from "@/server/phases/testing-failed-tests"
import { submitThesis } from "@/server/phases/testing-thesis"
import { createThesisWorld } from "@/server/thesis/testing-review"

import { draftChapter } from "./draft-chapter"
import { materialIn, oneSection, keyIn } from "./testing-draft"

// Projects whose phases went through the app: one opened for a change, and one with a
// thesis-only pass.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const ai = createFakeAi()

const thesis = createThesisWorld()

const tested = createTestsWorld()

beforeEach(() => {
  ai.sent.length = 0
  ai.answers({ sections: [] })
  ai.meanwhile(() => Promise.resolve())
})

afterAll(async () => {
  await thesis.database.pool.end()
  await tested.database.pool.end()
})

const ask = (world: Pick<typeof thesis, "ctx">, team: Team, toolId: string) =>
  draftChapter({
    ctx: world.ctx(team.kwaku),
    input: { projectId: team.id, toolId },
    provider: ai.provider,
  })

it("reads the approved version of a phase that is open for a change", async () => {
  const team = await thesis.begin()

  await thesis.setWorkspace(team.workspace, { plan: "studio_ai" })
  await thesis.ask(team, team.kwaku, { workbook: "02B", now: at(40) })
  await thesis.reopen(team, team.lecturer, at(41))
  await thesis.changeMatrix()
  await ask(thesis, team, "02G-CH-04")

  const { text } = ai.sent[0]!

  expect(materialIn(text).parts.map(({ code }) => code)).toContain(
    `${BELIEVE_AND_PUGH}:pugh`
  )
  expect(text).not.toContain("Two drums cost less to clean")
})

it("leaves a chapter that was approved, and the team's signatures, as they are", async () => {
  const team = await thesis.begin()
  const { database } = thesis

  await submitThesis(database, {
    projectId: team.id,
    track: "AC-PD",
    workbook: "02G",
    by: team.kwaku,
    at: at(30),
  })
  // As they are while the phase is open.
  await database
    .update(toolRecords)
    .set({ state: "draft", submittedBy: null, submittedAt: null })
    .where(eq(toolRecords.state, "submitted"))
  await thesis.sign(team, team.kwaku, "PL", { workbook: "02G" })
  await thesis.setWorkspace(team.workspace, { plan: "studio_ai" })

  const everything = async () => ({
    records: await database.select().from(toolRecords).orderBy(toolRecords.id),
    reviews: await database
      .select()
      .from(chapterReviews)
      .orderBy(chapterReviews.id),
    signatures: await database.select().from(phaseSignatures),
    signOffs: (await thesis.pageOf("02G")).signOffs,
    chapter: await thesis.stands("CH-04"),
  })

  const before = await everything()

  expect(before.signOffs.some(({ decision }) => decision)).toBe(true)
  expect(before.chapter).toEqual(["ready", "approved"])

  ai.meanwhile(() => {
    const { parts } = materialIn(ai.sent.at(-1)!.text)
    const { key } = parts.find(({ rows }) => rows.length > 0)!.rows[0]!

    ai.answers({ sections: [oneSection("Concepts", "It was chosen.", [key])] })

    return Promise.resolve()
  })
  await expect(ask(thesis, team, "02G-CH-04")).resolves.toEqual({ count: 1 })
  expect(await everything()).toEqual(before)
})

it("gives the conclusions a failed test as a row after a thesis-only pass", async () => {
  const team = await tested.begin()

  await tested.prepare(results({ "TST-06": "Fail" }))
  await tested.signEach()
  await tested.askPass()
  await tested.pass()
  await tested.setWorkspace(team.workspace, { plan: "studio_ai" })

  ai.meanwhile(() => {
    const { text } = ai.sent.at(-1)!

    ai.answers({
      sections: [
        oneSection("Limitations", "The seal leaked.", [
          materialIn(text).limitations![0]!.key,
          keyIn(text, "P6.3 TST-06"),
        ]),
      ],
    })

    return Promise.resolve()
  })
  await expect(ask(tested, team, "02G-CH-09")).resolves.toEqual({ count: 1 })

  const { limitations } = materialIn(ai.sent[0]!.text)

  expect(limitations).toMatchObject([{ name: "P6.3 TST-06" }])
  expect(limitations![0]!.says).toEqual(
    expect.arrayContaining([
      ["Limitation", "Failed test"],
      ["Why", WHY],
      ["What should be done next", NEXT],
    ])
  )

  // Another chapter has no limitations, and so no such rows.
  ai.meanwhile(() => Promise.resolve())
  ai.answers({ sections: [] })
  await ask(tested, team, "02G-CH-02")
  expect(materialIn(ai.sent[1]!.text).limitations).toBeUndefined()
})
