import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { chapterMessages } from "@/lib/thesis-review"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, type Team } from "@/server/phases/testing"
import { DONE } from "@/server/phases/testing-marks"

import { readChapterReview } from "./read-review"
import { chapterId, createThesisWorld, REVISE } from "./testing-review"

// Each test starts after two phases went through the app.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { stands, handOver, approveOne, revise, write, unread, linesOf } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const NOT_ON_TEAM = "Only a student on the team can do this."

describe("where a chapter stands, step by step", () => {
  it("goes from nothing to approved, and back with an edit", async () => {
    expect(await stands("CH-02")).toEqual(["not_started", undefined])

    await write("CH-02", "One")
    expect(await stands("CH-02")).toEqual(["drafting", undefined])

    await handOver("CH-02")
    expect(await stands("CH-02")).toEqual(["ready", "waiting"])

    await write("CH-02", "Two")
    expect(await stands("CH-02")).toEqual(["drafting", undefined])

    await handOver("CH-02")
    await approveOne("CH-02")
    expect(await stands("CH-02")).toEqual(["ready", "approved"])

    await write("CH-02", "Three")
    expect(await stands("CH-02")).toEqual(["drafting", "changed"])

    // The same words again are what was approved.
    await write("CH-02", "Two ")
    expect(await stands("CH-02")).toEqual(["ready", "approved"])
  })

  it("keeps a request for revisions until the chapter is handed over again", async () => {
    await write("CH-02", "One")
    await handOver("CH-02")
    await revise("CH-02")
    expect(await stands("CH-02")).toEqual(["drafting", "revisions", REVISE])

    await write("CH-02", "Two")
    expect(await stands("CH-02")).toEqual(["drafting", "revisions", REVISE])

    await handOver("CH-02")
    expect(await stands("CH-02")).toEqual(["ready", "waiting"])

    await write("CH-02", "Three")
    expect(await stands("CH-02")).toEqual(["drafting", "revisions", REVISE])

    await handOver("CH-02")
    await approveOne("CH-02")
    await write("CH-02", "Four")
    expect(await stands("CH-02")).toEqual(["drafting", "changed"])
  })

  it("asks for revisions of an approved chapter too, and keeps the approval's row", async () => {
    await write("CH-02")
    await world.pass("CH-02")
    await revise("CH-02")
    expect(await stands("CH-02")).toEqual(["drafting", "revisions", REVISE])
    expect(
      (await world.handOvers()).map(({ number, decision }) => [
        number,
        decision,
      ])
    ).toEqual([
      [1, "approved"],
      [2, "revisions"],
    ])
  })

  it("does not count the estimated pages", async () => {
    await write("CH-02", "One", { pages: 3 })
    await world.pass("CH-02")
    await write("CH-02", "One", { pages: 9 })
    expect(await stands("CH-02")).toEqual(["ready", "approved"])
  })

  it("counts the references of a chapter", async () => {
    await write("CH-10", "One", { sources: [{ source: "Pugh, 1991" }] })
    await world.pass("CH-10")
    await write("CH-10", "One", { sources: [{ source: "Pugh, 1990" }] })
    expect(await stands("CH-10")).toEqual(["drafting", "changed"])
  })
})

describe("handing over", () => {
  it("is refused for a chapter that is not complete, with how much is missing", async () => {
    await write("CH-02", "")
    expect(await refused(handOver("CH-02"))).toBe(
      "Finish the chapter first. 1 answer is missing or wrong."
    )

    await world.save(chapterId("CH-02"), { sections: [{}] })
    expect(await refused(handOver("CH-02"))).toBe(
      "Finish the chapter first. 2 answers are missing or wrong."
    )
    expect((await world.box("CH-02")).isComplete).toBe(false)

    await write("CH-02")
    expect((await world.box("CH-02")).isComplete).toBe(true)
  })

  it("is refused once it waits, was approved, or was not started", async () => {
    expect(await refused(handOver("CH-02"))).toBe(chapterMessages.notStarted)
    await write("CH-02")
    expect(
      await world.inOrder(team, [
        () => handOver("CH-02"),
        () => handOver("CH-02", team.esi),
      ])
    ).toEqual([DONE, "This chapter is already waiting for the supervisor."])

    await approveOne("CH-02")
    expect(await refused(handOver("CH-02"))).toBe(
      "This chapter is already approved."
    )
  })

  it("is only for a student on the team", async () => {
    await write("CH-02")

    for (const actor of [
      team.lecturer,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      expect(await refused(handOver("CH-02", actor))).toBe(NOT_ON_TEAM)
      expect((await world.box("CH-02", actor)).may.hand).toBe(false)
    }

    expect(await refused(handOver("CH-02", team.yaw))).toBe("Page not found")
    expect(await refused(world.page(team.yaw))).toBe("Page not found")
    expect(await refused(handOver("CH-02", team.esi))).toBe(DONE)
  })

  it("is refused for what is no chapter", async () => {
    expect(await refused(handOver("P1.1"))).toBe("Page not found")
  })
})

describe("deciding", () => {
  beforeEach(async () => {
    await write("CH-02", "One")
    await handOver("CH-02")
  })

  it("is only for the confirmed supervisor", async () => {
    for (const actor of [
      team.kwaku,
      await world.addPersonAs("Observer"),
      await world.addPersonAs("Mentor"),
    ]) {
      expect(await refused(approveOne("CH-02", { actor }))).toBe(UNCONFIRMED)
      expect(await refused(revise("CH-02", { actor }))).toBe(UNCONFIRMED)
      expect((await world.box("CH-02", actor)).may.decide).toBe(false)
    }

    expect(await refused(approveOne("CH-02", { actor: team.yaw }))).toBe(
      "Page not found"
    )
    expect(await stands("CH-02")).toEqual(["ready", "waiting"])
  })

  it.each([
    "is not confirmed",
    "became a student",
    "is a student on the team too",
  ] as const)("is not for a supervisor who %s", async (who) => {
    await world.noLonger[who]()

    expect(await refused(approveOne("CH-02"))).toBe(UNCONFIRMED)
    expect(await refused(revise("CH-02"))).toBe(UNCONFIRMED)
    expect((await world.box("CH-02")).may.decide).toBe(false)
  })

  it("has no hash for a sheet that was read before the last save", async () => {
    const at = {
      ctx: world.ctx(team.lecturer),
      input: { projectId: team.id, toolId: chapterId("CH-02") },
    }

    const page = await readShownScreen(at)

    if (!page || page.version) {
      throw new Error("The chapter is not shown")
    }

    const shown = { updatedAt: page.screen.record?.updatedAt }

    const boxOf = () =>
      readChapterReview({ ...at, input: { ...at.input, shown } })

    expect((await boxOf())?.hash).toBe((await world.box("CH-02")).hash)
    expect((await boxOf())?.hash).toBeDefined()

    await write("CH-02", "Two")
    await handOver("CH-02")

    expect((await boxOf())?.hash).toBeUndefined()
    expect((await world.box("CH-02")).hash).toBeDefined()
  })

  it("is refused for a chapter the supervisor did not see", async () => {
    const { hash } = await world.box("CH-02")

    await write("CH-02", "Two")

    for (const decide of [approveOne, revise]) {
      expect(await refused(decide("CH-02", { hash, seen: "waiting" }))).toBe(
        "The team changed this chapter. Read it again first."
      )
    }

    // Nor is one decided that nobody handed over.
    expect(await refused(approveOne("CH-02"))).toBe(
      chapterMessages.decidedAlready
    )
  })

  it("of two at once saves one", async () => {
    const { hash } = await world.box("CH-02")
    const seen = { hash, seen: "waiting" } as const

    expect(
      await world.inOrder(team, [
        () => approveOne("CH-02", seen),
        () => revise("CH-02", seen),
      ])
    ).toEqual([DONE, "This chapter was already decided."])
    expect(await stands("CH-02")).toEqual(["ready", "approved"])
    expect(await world.handOvers()).toHaveLength(1)
  })

  it("asks what needs changing", async () => {
    expect(await refused(revise("CH-02", { reason: " " }))).toBe(
      "Say what needs changing."
    )
    expect(await stands("CH-02")).toEqual(["ready", "waiting"])
  })

  it("is refused twice for an approval", async () => {
    await approveOne("CH-02")
    expect(await refused(approveOne("CH-02"))).toBe(
      "This chapter is already approved."
    )
  })
})

describe("who is told", () => {
  const told = async (kind: Parameters<typeof linesOf>[0]) =>
    (await linesOf(kind)).map(({ personId, title, text, path }) => [
      personId,
      title,
      text,
      path,
    ])

  const students = () => [team.kwaku, team.esi, team.abena].toSorted()

  const path = () => `/projects/${team.id}/tools/02G-CH-02`

  it("is the supervisor of a chapter that is ready, until an edit takes it back", async () => {
    await write("CH-02", "One")
    await handOver("CH-02")
    expect(await told("chapter_handed_over")).toEqual([
      [team.lecturer, "CH-02 of Peeler is ready for your review", null, path()],
    ])

    // An edit of the estimate takes nothing back.
    await write("CH-02", "One", { pages: 4 })
    expect(await unread("chapter_handed_over")).toHaveLength(1)
    await write("CH-02", "Two")
    expect(await unread("chapter_handed_over")).toEqual([])
    expect(world.sent()).toEqual([])
  })

  it.each(["chapter_approved", "chapter_revisions"] as const)(
    "is every student of %s, and the supervisor's line is read",
    async (kind) => {
      await write("CH-02")
      await write("CH-09")
      await handOver("CH-02")
      await handOver("CH-09")

      const isApproved = kind === "chapter_approved"

      await (isApproved ? approveOne("CH-02") : revise("CH-02"))

      const lines = await told(kind)

      expect(lines.map(([personId]) => personId).toSorted()).toEqual(students())
      expect(lines[0]!.slice(1)).toEqual(
        isApproved
          ? ["CH-02 is approved", null, path()]
          : ["CH-02 needs revisions", REVISE, path()]
      )
      // The other chapter still waits.
      expect(
        (await unread("chapter_handed_over")).map(({ title }) => title)
      ).toEqual(["CH-09 of Peeler is ready for your review"])
      expect(world.sent()).toEqual([])
    }
  )

  it("is in the audit log, with the chapter", async () => {
    await write("CH-02")
    await handOver("CH-02")
    await approveOne("CH-02")
    await revise("CH-02")

    expect(
      (await world.auditOf("updated", "thesis_chapter.02G-CH-02")).map(
        ({ oldValue, newValue }) => [oldValue, newValue]
      )
    ).toEqual([
      [{ review: null }, { review: "waiting" }],
      [{ review: "waiting" }, { review: "approved" }],
      [{ review: "approved" }, { review: "revisions", comment: REVISE }],
    ])
  })
})
