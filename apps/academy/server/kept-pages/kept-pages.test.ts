import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { keptPages, personProjectRoles } from "@/db/schema"
import { MOST_OPEN, MOST_PINS, PINS_FULL, type PageRef } from "@/lib/kept-pages"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  MASTER_SPEC,
  SCOPE_AND_SIPOC,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { createMinutesWorld } from "@/server/minutes/testing"
import { refused, type Team } from "@/server/phases/testing"

import { closeOpened, pinPage, rememberOpened, unpinPage } from "./keep-page"
import { readProjectHere } from "./may-open"
import { readKept } from "./read-kept"

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 })

const world = createMinutesWorld()

const { database, ctx } = world

const setUp = world.once(() => world.setUp())

let team: Team

// Each thing a person does comes a second after the one before.
let clock = 0

const next = () => new Date(Date.UTC(2027, 0, 10) + (clock += 1000))

beforeEach(async () => {
  team = await setUp()
  clock = 0
})

afterAll(async () => {
  await database.pool.end()
})

const screen = (key: string): PageRef => ({
  projectId: team.id,
  kind: "screen",
  key,
})

const page = (key: string): PageRef => ({
  projectId: team.id,
  kind: "page",
  key,
})

const outside = (key: string): PageRef => ({ kind: "page", key })

const open = (person: string, input: PageRef) =>
  rememberOpened({ ctx: ctx(person), input, now: next() })

const pin = (person: string, input: PageRef) =>
  pinPage({ ctx: ctx(person), input, now: next() })

const kept = async (person: string) =>
  readKept({
    ctx: ctx(person),
    here: await readProjectHere(ctx(person), team.id),
  })

const openOf = async (person: string) =>
  (await kept(person)).open.map(({ key }) => key)

const pinsOf = async (person: string) =>
  (await kept(person)).pins.map(({ key }) => key)

const rowsOf = (person: string) =>
  database.select().from(keptPages).where(eq(keptPages.personId, person))

const leave = (person: string) =>
  database
    .delete(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.personId, person),
        eq(personProjectRoles.projectId, team.id)
      )
    )

const notThere = "This page is not there."

describe("the open screens", () => {
  it("stand in the order they were opened, and stay there when opened again", async () => {
    await open(team.esi, screen(MASTER_SPEC))
    await open(team.esi, screen(DESIGN_BRIEF))
    await open(team.esi, screen(CYCLE_PLAN))
    await open(team.esi, screen(MASTER_SPEC))

    expect(await openOf(team.esi)).toEqual([
      MASTER_SPEC,
      DESIGN_BRIEF,
      CYCLE_PLAN,
    ])

    expect((await kept(team.esi)).open[0]).toMatchObject({
      label: "P1.6 Master Design Spec",
      href: `/projects/${team.id}/tools/${MASTER_SPEC}`,
      ring: { is: "not_started", word: "Not started" },
    })
  })

  it("belong to one person", async () => {
    await open(team.esi, screen(MASTER_SPEC))
    await pin(team.esi, screen(MASTER_SPEC))

    expect(await kept(team.kwaku)).toMatchObject({ open: [], pins: [] })

    // Nor does closing reach somebody else's.
    await closeOpened({ ctx: ctx(team.kwaku), input: screen(MASTER_SPEC) })
    await unpinPage({ ctx: ctx(team.kwaku), input: screen(MASTER_SPEC) })

    expect(await kept(team.esi)).toMatchObject({
      open: [{ key: MASTER_SPEC }],
      pins: [{ key: MASTER_SPEC }],
    })
  })

  it("are eight at most, and the one not looked at for the longest time goes", async () => {
    const minutes: string[] = []

    for (let at = 0; at < MOST_OPEN; at += 1) {
      const id = await world.startMinutes(team, team.esi)

      minutes.push(id)
      await open(team.esi, { projectId: team.id, kind: "minutes", key: id })
    }

    await open(team.esi, {
      projectId: team.id,
      kind: "minutes",
      key: minutes[0]!,
    })
    await open(team.esi, screen(MASTER_SPEC))

    expect(await openOf(team.esi)).toEqual([
      minutes[0],
      ...minutes.slice(2),
      MASTER_SPEC,
    ])
    expect(await rowsOf(team.esi)).toHaveLength(MOST_OPEN)
  })

  it("keep a pin when they are closed, and a pin that goes leaves them open", async () => {
    await open(team.esi, screen(MASTER_SPEC))
    await pin(team.esi, screen(MASTER_SPEC))
    await closeOpened({ ctx: ctx(team.esi), input: screen(MASTER_SPEC) })

    expect(await openOf(team.esi)).toEqual([])
    expect(await pinsOf(team.esi)).toEqual([MASTER_SPEC])

    await open(team.esi, screen(MASTER_SPEC))
    await unpinPage({ ctx: ctx(team.esi), input: screen(MASTER_SPEC) })

    expect(await openOf(team.esi)).toEqual([MASTER_SPEC])
    expect(await pinsOf(team.esi)).toEqual([])

    await closeOpened({ ctx: ctx(team.esi), input: screen(MASTER_SPEC) })
    // In another tab it was open still.
    await closeOpened({ ctx: ctx(team.esi), input: screen(MASTER_SPEC) })

    expect(await rowsOf(team.esi)).toEqual([])
  })

  it("have the minutes this person may read, until these are deleted", async () => {
    const id = await world.startMinutes(team, team.kwaku)
    const minutes: PageRef = { projectId: team.id, kind: "minutes", key: id }
    const observer = await world.joinAs(team, "Ofori Observer", "Observer")

    // An observer reads no draft.
    expect(await refused(open(observer, minutes))).toBe(notThere)

    await open(team.esi, minutes)
    await open(team.kwaku, minutes)

    expect((await kept(team.esi)).open).toMatchObject([
      { kind: "minutes", key: id, ring: { word: "Draft" } },
    ])

    await world.remove(team, team.kwaku, id)

    expect(await rowsOf(team.esi)).toEqual([])
    expect(await rowsOf(team.kwaku)).toEqual([])
  })
})

describe("what somebody may not open", () => {
  it("is neither remembered nor pinned", async () => {
    const stranger = await world.addPerson("Yaa Stranger", "yaa.s@x.example")

    for (const input of [screen(MASTER_SPEC), page("calendar")]) {
      expect(await refused(pin(stranger, input))).toBe(notThere)
      expect(await refused(open(stranger, input))).toBe(notThere)
    }

    // Its phase has not opened.
    expect(await refused(pin(team.esi, screen(TRANSFORMATION)))).toBe(notThere)
    expect(await rowsOf(stranger)).toEqual([])
    expect(await rowsOf(team.esi)).toEqual([])
  })

  it.each([
    ["an address", "https://evil.example"],
    ["a path", "/projects/1/calendar"],
    ["an unknown page", "settings"],
    ["a page of finance staff", "payments"],
    ["nothing", ""],
  ])("is %s in the place of a page", async (_, key) => {
    for (const input of [
      outside(key),
      page(key),
      screen(key),
      { projectId: team.id, kind: "minutes" as const, key },
      { projectId: key, kind: "page" as const, key: "calendar" },
    ]) {
      expect(await refused(pin(team.esi, input))).toBe(notThere)
    }

    expect(await rowsOf(team.esi)).toEqual([])
  })

  it("is Feedback for a student's account and Received feedback for IMHOGEN's staff alone", async () => {
    await pin(team.esi, outside("feedback"))
    await pin(team.ama, outside("received-feedback"))

    expect((await kept(team.esi)).pins).toMatchObject([
      { key: "feedback", href: "/feedback/give", label: "Feedback" },
    ])
    expect((await readKept({ ctx: ctx(team.ama) })).pins).toMatchObject([
      { href: "/feedback/received", label: "Received feedback" },
    ])

    expect(await refused(pin(team.esi, outside("received-feedback")))).toBe(
      notThere
    )
    expect(await refused(pin(team.ama, outside("feedback")))).toBe(notThere)
  })

  it("has no page of the menu among the open screens", async () => {
    expect(await refused(open(team.esi, page("calendar")))).toBe(notThere)
  })

  it("goes from the pins of whoever left the project, and is back with them", async () => {
    await pin(team.esi, screen(MASTER_SPEC))
    await pin(team.esi, page("calendar"))
    await pin(team.esi, outside("projects"))

    // Outside the project each says which one it is of.
    const { pins } = await readKept({ ctx: ctx(team.esi) })

    expect(pins.map(({ key }) => key)).toEqual([
      MASTER_SPEC,
      "calendar",
      "projects",
    ])
    expect(pins.map(({ of }) => of !== undefined)).toEqual([true, true, false])

    await leave(team.esi)

    expect(
      (await readKept({ ctx: ctx(team.esi) })).pins.map(({ key }) => key)
    ).toEqual(["projects"])

    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.esi, role: "DE" })

    expect(await pinsOf(team.esi)).toEqual([
      MASTER_SPEC,
      "calendar",
      "projects",
    ])
  })

  it("goes with its phase as the route changes, and is back with it", async () => {
    await open(team.esi, screen(MASTER_SPEC))
    await open(team.esi, screen(LIFE_PHASE_ANALYSIS))
    await pin(team.esi, screen(MASTER_SPEC))
    await pin(team.esi, page("phase:02A"))

    await world.changeRoute(team, "existing_process", "AC-PR-A")

    expect(await openOf(team.esi)).toEqual([])
    expect(await pinsOf(team.esi)).toEqual([])
    expect(await refused(open(team.esi, screen(MASTER_SPEC)))).toBe(notThere)

    // Screens of the new route take nobody's place.
    await world.setPhase(team, "03A", "open")
    await open(team.esi, screen(SCOPE_AND_SIPOC))
    expect(await openOf(team.esi)).toEqual([SCOPE_AND_SIPOC])

    await world.changeRoute(team, "machine", "AC-PD")
    await world.setPhase(team, "02A", "open")

    expect(await openOf(team.esi)).toEqual([MASTER_SPEC, LIFE_PHASE_ANALYSIS])
    expect(await pinsOf(team.esi)).toEqual([MASTER_SPEC, "phase:02A"])
  })
})

describe("the pins", () => {
  const ten = [
    "overview",
    "work",
    "form",
    "team",
    "calendar",
    "limits",
    "phase:02A",
    "phase:02B",
    "phase:02C",
    "phase:02D",
  ]

  it("are ten at most, also when two come at once", async () => {
    for (const key of ten.slice(0, 9)) {
      await pin(team.esi, page(key))
    }

    const both = await Promise.allSettled([
      pin(team.esi, page(ten[9]!)),
      pin(team.esi, screen(MASTER_SPEC)),
    ])

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await pinsOf(team.esi)).toHaveLength(MOST_PINS)

    expect(await refused(pin(team.esi, page("phase:02E")))).toBe(PINS_FULL)

    // Again is no eleventh, and one that goes makes room.
    await pin(team.esi, page("overview"))
    await unpinPage({ ctx: ctx(team.esi), input: page("overview") })
    await pin(team.esi, page("phase:02E"))

    expect((await pinsOf(team.esi)).at(-1)).toBe("phase:02E")
  })

  it("count only those that lead somewhere", async () => {
    for (const key of ten) {
      await pin(team.esi, page(key))
    }

    await leave(team.esi)
    await pin(team.esi, outside("projects"))

    expect(
      (await readKept({ ctx: ctx(team.esi) })).pins.map(({ key }) => key)
    ).toEqual(["projects"])
  })
})

it("has no row of the system, and none that is neither open nor pinned", async () => {
  const row = {
    personId: "00000000-0000-4000-8000-000000000001",
    projectId: team.id,
    kind: "screen" as const,
    key: MASTER_SPEC,
  }

  await expect(
    database.insert(keptPages).values({ ...row, pinnedAt: new Date() })
  ).rejects.toThrow()
  await expect(
    database.insert(keptPages).values({ ...row, personId: team.esi })
  ).rejects.toThrow()
  await expect(
    database.insert(keptPages).values({
      ...row,
      personId: team.esi,
      key: "//evil.example",
      pinnedAt: new Date(),
    })
  ).rejects.toThrow()
})
