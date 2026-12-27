import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { rowLink } from "@/lib/minutes/record-link"
import { itemTotals } from "@/lib/minutes/items"
import { MASTER_SPEC } from "@/lib/tool-id"
import { refused, type Team } from "@/server/phases/testing"
import { minutesContent } from "@/server/pdf/minutes-pdf"

import { finishedItems } from "./finished-items"
import { createFinalWorld } from "./testing-final"

vi.setConfig({ testTimeout: 40_000 })

const world = createFinalWorld()

const {
  database,
  ctx,
  joinAs,
  completeDraft,
  finalize,
  items,
  setStatus,
  task,
  parked,
} = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const DECISION = { decision: "Keep the length", why: "It fits the door" }

describe("the items of a project", () => {
  it("are those of finished minutes, the oldest date first and none last", async () => {
    const id = await completeDraft(team, {
      title: "First",
      decisions: [DECISION],
      parked: [parked(team.abena)],
      tasks: [task(team.esi)],
    })

    const other = await completeDraft(team, {
      title: "Second",
      tasks: [task(team.esi, { dueDate: "2026-11-25", priority: "High" })],
    })

    expect(await items(team, team.kwaku)).toEqual([])
    await finalize(team, team.kwaku, id)
    await finalize(team, team.kwaku, other)
    await completeDraft(team, { title: "Draft", tasks: [task(team.esi)] })

    const found = await items(team, team.esi, new Date("2026-12-10T09:00:00Z"))

    expect(
      found.map(({ minutesTitle, id: item, isPast }) => [
        minutesTitle,
        item,
        isPast,
      ])
    ).toEqual([
      ["Second", "ACT-01", true],
      ["First", "PRK-01", true],
      ["First", "ACT-01", false],
      ["First", "DEC-01", false],
    ])
    expect(found[2]).toMatchObject({
      kind: "task",
      person: "Esi Mansah (DE)",
      isMine: true,
      date: "2026-12-23",
      priority: "Medium",
      status: "Open",
      mayChange: true,
    })
    // Somebody else's, and a decision, which has none.
    expect(found[1]).toMatchObject({ isMine: false, mayChange: false })
    expect(found[3]).toMatchObject({ status: null, mayChange: false })
  })

  it("are read by an observer, who changes none, and by no stranger", async () => {
    const observer = await joinAs(team, "Kofi Asante", "Observer")
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)
    expect(await items(team, observer)).toMatchObject([{ mayChange: false }])
    expect(await refused(items(team, team.ama))).toBe("Page not found")
  })

  it("link to their record", async () => {
    await world.complete(team)

    const id = await completeDraft(team, {
      tasks: [
        task(team.esi, {
          link: rowLink(MASTER_SPEC, "specifications", "DS-014"),
        }),
      ],
    })

    await finalize(team, team.kwaku, id)
    expect((await items(team, team.esi))[0]?.link).toEqual({
      name: "P1.6 · DS-014",
      path: `/projects/${team.id}/tools/${MASTER_SPEC}`,
    })
  })

  it("go with a phase a new route takes away, and are back once it opens", async () => {
    const id = await completeDraft(team, {
      tasks: [task(team.esi, { priority: "High" })],
    })

    await finalize(team, team.kwaku, id)

    const pdf = () =>
      minutesContent({ ctx: ctx(team.kwaku), input: { minutesId: id } })

    await world.changeRoute(team, "existing_process", "AC-PR-A")

    const gone = await items(team, team.kwaku)

    expect(gone).toEqual([])
    expect(await finishedItems(database, team.id)).toEqual([])
    expect(itemTotals(gone)).toMatchObject({ total: 0, openHigh: 0 })
    expect(await refused(pdf())).toBe("These minutes are not there.")
    expect(
      await refused(setStatus(team, team.kwaku, id, "ACT-01", "Resolved"))
    ).toBe("These minutes are not there.")

    await world.changeRoute(team, "machine", "AC-PD")
    await world.setPhase(team, "02A", "open")
    expect(await items(team, team.kwaku)).toMatchObject([
      { id: "ACT-01", status: "Open" },
    ])
    await setStatus(team, team.kwaku, id, "ACT-01", "Resolved")
    expect((await pdf()).content.title).toBe("AG-1 Review")
  })
})
