import { and, eq } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import { auditLog, notifications, templateConsents } from "@/db/schema"
import { refusals } from "@/lib/screen-refusals"
import { PORTFOLIO_LOCK } from "@/lib/tool-id"
import { saveScreen } from "@/server/phases/save-screen"
import { refused } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"

import { readPortfolio } from "./read-portfolio"
import { agreeToReuse, takeBackReuse } from "./template-reuse"
import { createPortfolioWorld } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPortfolioWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const STUDENTS_ONLY = "Only the students can do this."

const NOT_THERE = "Page not found"

type Named = { id: string }

const agree = ({ id }: Named, actor: string) =>
  agreeToReuse({ ctx: ctx(actor), input: { projectId: id } })

const takeBack = ({ id }: Named, actor: string) =>
  takeBackReuse({ ctx: ctx(actor), input: { projectId: id } })

const agreed = async () =>
  (await database.select().from(templateConsents)).map(
    ({ personId }) => personId
  )

const reuseFor = async ({ id }: Named, actor: string) =>
  (await readPortfolio({ ctx: ctx(actor), input: { projectId: id } })).reuse

const linesOf = async ({ id }: Named) =>
  (
    await database
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.projectId, id), eq(auditLog.field, "template_reuse"))
      )
  )
    .map(({ actorId, oldValue, newValue }) => [actorId, oldValue, newValue])
    .toSorted()

describe("reuse as a template", () => {
  it("counts who agreed, tells each student only their own choice, and is in the audit log once", async () => {
    const team = await world.finished()
    const bells = await database.$count(notifications)

    expect(await reuseFor(team, team.esi)).toEqual({
      agreed: 0,
      students: 3,
      mine: false,
    })

    await agree(team, team.esi)
    await agree(team, team.esi)
    expect(await reuseFor(team, team.esi)).toEqual({
      agreed: 1,
      students: 3,
      mine: true,
    })
    expect(await reuseFor(team, team.kwaku)).toMatchObject({ mine: false })

    // Readers see the count and have no choice.
    for (const reader of [team.lecturer, team.observer, team.mentor]) {
      expect(await reuseFor(team, reader)).toEqual({ agreed: 1, students: 3 })
    }

    await takeBack(team, team.esi)
    await takeBack(team, team.esi)
    expect(await agreed()).toEqual([])
    expect(await linesOf(team)).toEqual(
      [
        [team.esi, "agreed", "not agreed"],
        [team.esi, "not agreed", "agreed"],
      ].toSorted()
    )
    expect(await database.$count(notifications)).toBe(bells)
  })

  it("is always the choice of the person who asks, whatever else is sent", async () => {
    const team = await world.finished()

    const forSomeoneElse = {
      projectId: team.id,
      personId: team.kwaku,
      actor: team.kwaku,
    }

    await agreeToReuse({ ctx: ctx(team.esi), input: forSomeoneElse })
    expect(await agreed()).toEqual([team.esi])
    await agree(team, team.kwaku)
    await takeBackReuse({ ctx: ctx(team.esi), input: forSomeoneElse })
    expect(await agreed()).toEqual([team.kwaku])
  })

  it("is refused for the supervisor, an observer, a mentor and everyone else", async () => {
    const team = await world.finished()

    for (const act of [agree, takeBack]) {
      for (const actor of [team.lecturer, team.observer, team.mentor]) {
        expect(await refused(act(team, actor))).toBe(STUDENTS_ONLY)
      }

      for (const actor of [team.outsider, team.staff]) {
        expect(await refused(act(team, actor))).toBe(NOT_THERE)
      }
    }

    expect(await agreed()).toEqual([])
  })

  it("works on no project that is under way or was closed early", async () => {
    const team = await world.almostFinished()

    const nothingWorks = async () => {
      for (const act of [agree, takeBack]) {
        expect(await refused(act(team, team.kwaku))).toBe(NOT_THERE)
      }
    }

    await nothingWorks()
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "Stopped." },
    })
    await nothingWorks()
  })

  it("leaves everything else of a finished project refused", async () => {
    const team = await world.finished()

    await agree(team, team.kwaku)
    expect(
      await refused(
        saveScreen({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, toolId: PORTFOLIO_LOCK, values: {} },
        })
      )
    ).toBe(refusals.finalApproval)
  })
})
