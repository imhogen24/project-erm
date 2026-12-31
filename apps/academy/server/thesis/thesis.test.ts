import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles, toolRecords, type JsonObject } from "@/db/schema"
import { phaseTreeOf } from "@/lib/phase-tree"
import { passingResearchAnswers } from "@/lib/research-parity"
import { passingResearchVaultAnswers } from "@/lib/research-vault"
import { RESEARCH_PARITY, RESEARCH_VAULT } from "@/lib/tool-id"
import { whyNoComment } from "@imhogen/engine/comments/comments"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, type Team } from "@/server/phases/testing"
import { DONE } from "@/server/phases/testing-marks"
import {
  createResearchWorld,
  FEASIBLE,
  NOT_FEASIBLE,
  REASON,
} from "@/server/phases/testing-research"
import { approveChapters } from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"
import { uploadRefusal } from "@/server/files/upload-refusal"

import { approvedWorkForLastPhase } from "./last-phase-approved"
import { readThesis } from "./read-thesis"

vi.setConfig({ testTimeout: 30_000 })

const world = createResearchWorld()

const { database, ctx, page } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const LEFT_OUT = "This chapter is left out of the thesis."

const section = (heading = "Summary", text = "Three drying runs.") => ({
  heading,
  text,
})

const chapter = (number: number) => `04H-CH-${String(number).padStart(2, "0")}`

// CH-06 is about the phase that has an approved screen, so it picks a part of it.
const complete = (number: number): JsonObject => ({
  sections: [
    { ...section(), ...(number === 6 && { approved: "04E-P5.4:verdict" }) },
  ],
})

const write = (
  number: number,
  values: JsonObject = complete(number),
  actor = team.kwaku
) => world.save(team, actor, chapter(number), values)

const thesis = (actor = team.kwaku) =>
  readThesis({ ctx: ctx(actor), input: { projectId: team.id } })

const open = (number: number, actor = team.kwaku) =>
  readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: chapter(number) },
  })

async function mayWrite(number: number, actor: string) {
  const shown = await open(number, actor)

  return shown?.version === undefined && shown?.screen.can.write
}

// The fifth phase ends with a thesis-only pass, so the last one is open.
async function passToThesis() {
  await world.submitP5(NOT_FEASIBLE)
  await world.thesisOnly()
}

// P8.1 with every audit it needs on Pass, and P8.3 complete.
async function audited() {
  const work = await approvedWorkForLastPhase(database, { id: team.id })

  await world.save(
    team,
    team.kwaku,
    RESEARCH_PARITY,
    passingResearchAnswers(work)
  )
  await world.save(
    team,
    team.kwaku,
    RESEARCH_VAULT,
    passingResearchVaultAnswers(work)
  )
}

// Every chapter approved as it is, as the last phase asks.
const approved = () =>
  approveChapters(database, {
    projectId: team.id,
    track: "AC-RD",
    by: team.lecturer,
    at: NOW,
  })

const lastPhase = async () =>
  (
    await phaseTreeOf(
      ctx(team.kwaku),
      await openProject({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id },
      })
    )
  ).workbooks.at(-1)!

describe("the thesis", () => {
  it("is not there before the last phase opens, and its link is greyed", async () => {
    expect(await refused(thesis())).toBe("Page not found")

    const { morePages, folders, tools } = await lastPhase()

    expect(morePages).toEqual([
      { href: `/projects/${team.id}/thesis`, label: "Thesis", open: false },
    ])
    expect(folders).toEqual([{ id: "chapters", label: "Chapters" }])
    expect(tools.map(({ toolId, folder }) => [toolId, folder])).toEqual([
      [RESEARCH_PARITY, undefined],
      [RESEARCH_VAULT, undefined],
      ...Array.from({ length: 10 }, (_, index) => [
        chapter(index + 1),
        "chapters",
      ]),
      ["04H-SLIDES", undefined],
    ])
    expect(tools.some(({ open: isOpen }) => isOpen)).toBe(false)
  })

  it("gives every chapter with its number, or why it is left out, and its sections", async () => {
    await passToThesis()
    await write(2, {
      sections: [section(), section("Aim", "Dry peels.")],
      pages: 6,
    })
    await write(9, { pages: 3.5 })

    const { chapters, totals, standing } = await thesis()

    expect(standing.state).toBe("open")
    expect(
      chapters.map(({ id, number, leftOut, isStarted }) => [
        id,
        number ?? leftOut,
        isStarted,
      ])
    ).toEqual([
      ["CH-01", undefined, false],
      ["CH-02", 1, true],
      ["CH-03", 2, false],
      ["CH-04", 3, false],
      ["CH-05", 4, false],
      ["CH-06", 5, false],
      ["CH-07", "P6 was skipped.", false],
      ["CH-08", "P7 was skipped.", false],
      ["CH-09", 6, true],
      ["CH-10", undefined, false],
    ])
    expect(
      chapters[1]!.sections.map(({ heading, text }) => [heading, text])
    ).toEqual([
      ["Summary", "Three drying runs."],
      ["Aim", "Dry peels."],
    ])
    expect(totals).toEqual({ chapters: 8, started: 2, pages: 6 })
  })

  it("is read by the supervisor and an observer, and by nobody who is not on the project", async () => {
    await passToThesis()
    await write(2)

    const observer = team.kofi

    expect((await thesis(team.lecturer)).totals.started).toBe(1)
    expect(await refused(thesis(observer))).toBe("Page not found")

    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: observer, role: "Observer" })

    expect((await thesis(observer)).totals.started).toBe(1)
    expect(await mayWrite(2, observer)).toBe(false)
    expect(await mayWrite(2, team.lecturer)).toBe(false)
  })
})

describe("a chapter that is left out", () => {
  beforeEach(passToThesis)

  it("is not in the menu, has no page and takes no text, upload or comment", async () => {
    const shown = (await lastPhase()).tools.map(({ toolId }) => toolId)

    expect(shown).toEqual([
      RESEARCH_PARITY,
      RESEARCH_VAULT,
      ...[1, 2, 3, 4, 5, 6, 9, 10].map(chapter),
      "04H-SLIDES",
    ])
    expect(await refused(open(7))).toBe("Page not found")
    expect((await open(6))!.tool.id).toBe(chapter(6))

    const screen = { projectId: team.id, toolId: chapter(7) }

    expect(await refused(write(7))).toBe(LEFT_OUT)
    expect(await uploadRefusal(database, team.kwaku, screen)).toBe(LEFT_OUT)
    expect(await whyNoComment(database, team.kwaku, screen)).toBe(LEFT_OUT)
  })

  it("needs no record for the phase to be complete", async () => {
    const needed = [1, 2, 3, 4, 5, 6, 9, 10]

    for (const number of needed.slice(1)) {
      await write(number)
    }

    expect((await page("04H")).isComplete).toBe(false)

    await write(1)
    await audited()
    await world.tickAll(team, team.kwaku, "04H")
    // All are written, and none is approved.
    expect((await page("04H")).isComplete).toBe(false)
    await approved()

    const { isComplete, screens } = await page("04H")

    expect(isComplete).toBe(true)
    expect(screens.map(({ toolId }) => toolId)).toEqual([
      RESEARCH_PARITY,
      RESEARCH_VAULT,
      ...needed.map(chapter),
    ])
  })

  it("has its text again when it is needed, and is needed then", async () => {
    // Feasible after all: the sixth phase opens, and so do its chapter and the next.
    await world.changeP5(FEASIBLE, 10)
    expect((await thesis()).totals.chapters).toBe(10)
    await write(7, { sections: [section("Plan", "Eight runs.")], pages: 4 })

    await world.reopenAt(20)
    await world.submitP5(NOT_FEASIBLE, 22)
    await world.thesisOnly(23)

    const without = await thesis()

    expect(without.chapters[6]).toMatchObject({
      leftOut: "P6 was skipped.",
      isStarted: false,
      sections: [],
    })
    expect(without.totals).toEqual({ chapters: 8, started: 0, pages: 0 })

    await world.changeP5(FEASIBLE, 30)

    const again = await thesis()

    expect(again.chapters[6]!.leftOut).toBeUndefined()
    expect(again.chapters[6]!.sections).toMatchObject([
      { heading: "Plan", text: "Eight runs." },
    ])
    expect(again.totals).toEqual({ chapters: 10, started: 1, pages: 4 })
    expect((await page("04H")).screens).toHaveLength(12)
  })

  it("keeps its text through an approval without it", async () => {
    await world.changeP5(FEASIBLE, 10)
    await write(7, { sections: [section("Plan", "Eight runs.")] })
    await world.reopenAt(20)
    await world.submitP5(NOT_FEASIBLE, 22)
    await world.thesisOnly(23)

    for (const number of [1, 2, 3, 4, 5, 6, 9, 10]) {
      await write(number)
    }

    await audited()
    await approved()
    await world.hand("04H", 30)
    await world.approveAt(31, "04H")

    const stateOf = async (number: number) =>
      (
        await database
          .select({ state: toolRecords.state })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, team.id),
              eq(toolRecords.toolId, chapter(number))
            )
          )
      ).map(({ state }) => state)

    expect(await stateOf(7)).toEqual(["draft"])
    expect(await stateOf(6)).toEqual(["locked"])
  })
})

describe("what a bad result gives the thesis", () => {
  it("names nothing once there is no pass in force", async () => {
    await passToThesis()
    expect((await thesis()).limitations).toBeDefined()
    await world.changeP5(FEASIBLE, 10)
    expect((await thesis()).limitations).toBeUndefined()
  })

  it("names the result with the supervisor's reason, and each skipped phase", async () => {
    await passToThesis()

    const { limitations, chapters } = await thesis()

    expect(limitations).toMatchObject({
      tests: [],
      results: [
        {
          phase: { number: 5 },
          key: "not_feasible",
          result: "The idea is not feasible",
          reason: REASON,
        },
      ],
      skipped: [{ number: 6 }, { number: 7 }],
    })
    // The approved phase of the result, and the skipped ones.
    expect(chapters[5]!.work).toMatchObject([
      { phase: { number: 5 }, version: 1 },
    ])
    expect(chapters[6]!.work).toMatchObject([
      { phase: { number: 6 }, isSkipped: true },
    ])
    expect(chapters[8]!.work).toEqual([])
  })

  it("leaves out what a chapter that is left out had picked", async () => {
    await passToThesis()
    await world.changeP5(FEASIBLE, 10)
    await write(7, {
      sections: [{ ...section(), approved: "04F-P6.4:conclusion" }],
    })
    await world.reopenAt(20)
    await world.submitP5(NOT_FEASIBLE, 22)
    await world.thesisOnly(23)

    expect((await thesis()).chapters[6]!.sections).toEqual([])
    expect((await page("04H")).marks.open).toEqual([])
  })
})

describe("writing", () => {
  beforeEach(passToThesis)

  it("is done by two students in two chapters at once", async () => {
    await Promise.all([
      write(2, { sections: [section("Problem")] }, team.kwaku),
      write(3, { sections: [section("Field")] }, team.esi),
    ])

    const { chapters } = await thesis()

    expect(
      chapters.slice(1, 3).map(({ sections }) => sections[0]?.heading)
    ).toEqual(["Problem", "Field"])
  })

  it("goes on while an earlier phase is open for a change", async () => {
    await world.reopenAt(10)
    expect(await refused(write(2))).toBe(DONE)
  })

  it("is refused to the supervisor, in review and after approval", async () => {
    for (const number of [1, 2, 3, 4, 5, 6, 9, 10]) {
      await write(number)
    }

    expect(await refused(write(2, undefined, team.lecturer))).not.toBe(DONE)

    await audited()
    await approved()
    await world.hand("04H", 10)
    expect(await refused(write(2))).toBe("This phase is not open.")
    await world.approveAt(11, "04H")
    expect(await refused(write(2))).toBe(
      "This project has its final approval, so it cannot change."
    )
    expect((await thesis()).standing.state).toBe("approved")
  })

  it("counts what is missing on the page of the phase", async () => {
    const wrongOf = async (values: JsonObject) => {
      await write(2, values)

      return (await page("04H")).screens.find(
        ({ toolId }) => toolId === chapter(2)
      )!.wrong
    }

    expect(await wrongOf({ sections: [] })).toBe(1)
    expect(await wrongOf({ sections: [{}] })).toBe(2)
    expect(await wrongOf({ sections: [section()], pages: 0 })).toBe(1)
    expect(await wrongOf({ sections: [section()] })).toBe(0)
  })
})
