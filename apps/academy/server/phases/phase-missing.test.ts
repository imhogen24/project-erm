import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles, supervisorRequests } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { missingToSubmit } from "@/lib/phase-missing"
import { DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"

import { NOW } from "@/server/projects/testing"

import { BRIEF, createReviewWorld, withCell, type Team } from "./testing"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.complete(team)
  await world.signAll(team)
})

afterAll(async () => {
  await database.pool.end()
})

// What the page says beside Submit for review, and whether the button is off: the one is
// never there without the other.
async function reasons(workbook: Workbook = "02A") {
  const view = await world.view(team, team.kwaku, workbook)

  const missing = missingToSubmit({ projectId: team.id, workbook }, view)

  expect(view.isReadyToSubmit).toBe(missing.length === 0)

  return missing.map(({ what }) => what)
}

const CHANGED = expect.stringMatching(/signatures? no longer counts?/)

describe("Submit for review and the reasons beside it", () => {
  it("is on, with no reason, once everything is there", async () => {
    expect(await reasons()).toEqual([])
  })

  it("is off for a missing answer, which also outdates the signatures", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      gapIdentified: "",
    })

    expect(await reasons()).toEqual(
      expect.arrayContaining([expect.stringContaining("Design Brief"), CHANGED])
    )
  })

  it("is off for a check that fails", async () => {
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "conflicts", 1, { status: "Open" })
    )

    expect(await reasons()).toEqual(
      expect.arrayContaining(["1 check fails", CHANGED])
    )
  })

  it("is off for a document that is not ticked", async () => {
    await world.tick(team, team.kwaku, "REL-01", false)

    expect(await reasons()).toContain("1 document is not ticked")
  })

  it("is off for signatures of work that changed since", async () => {
    await world.editUnit(team, team.kwaku, "kg/h")

    expect(await reasons()).toEqual([CHANGED])
  })

  it("is off for a role nobody holds", async () => {
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "DE")
        )
      )

    expect(await reasons()).toContain("Nobody is DE Design Lead")
  })

  it("is off without a confirmed supervisor", async () => {
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))

    expect(await reasons()).toEqual([expect.stringMatching(/supervisor/i)])
  })
})

it("is off while an earlier phase is open for a change, with that sentence", async () => {
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

  await world.submit(team, team.kwaku)
  await world.approve(team, team.lecturer, { now: at(1) })
  await world.fillConcepts(team)
  await world.signAll(team, "02B")

  expect(await reasons("02B")).toEqual([])

  await world.ask(team, team.kwaku, { now: at(2) })
  await world.reopen(team, team.lecturer, at(3))

  expect(await reasons("02B")).toContain(
    "P1 is open for a change. It must be approved again first."
  )
})

it("is off for a signature that is missing", async () => {
  const other = await world.setUp()

  await world.complete(other)
  await world.sign(other, other.esi, "DE")
  team = other

  expect(await reasons()).toEqual(["2 signatures are missing"])
})
