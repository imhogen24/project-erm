import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  personProjectRoles,
  projectDetails,
  workspaceLog,
  workspaceStandards,
} from "@/db/schema"
import type { OwnStandardFields } from "@/lib/own-standards"
import { refusalOf } from "@/lib/refusal"
import { createPlanWorld } from "@/server/plans/testing"

import { addStandard, changeStandard, removeStandard } from "./change-standards"
import {
  listStandards,
  nameWithStandards,
  readStandardsHere,
} from "./read-standards"

const world = createPlanWorld()

const { database, ctx } = world

const NOT_FOUND = { code: "NOT_FOUND" }

const ONLY_OWNER = {
  code: "FORBIDDEN",
  message: "Only the workspace's owner can do this.",
}

const NOT_INCLUDED = {
  code: "LIMIT_EXCEEDED",
  message: "Academy Free does not include its own standards library.",
}

const CHANGED = { message: "This was changed already. Reload the page." }

const WELDS: OwnStandardFields = {
  kind: "standard",
  code: "WS-01",
  name: "Welds on food machines",
  usedFor: "Checking welds that touch food",
  text: "Grind it.\n\nLook at it.",
}

let team: Awaited<ReturnType<typeof world.begin>>

beforeEach(async () => {
  team = await world.begin()
  await world.put(team.id, { plan: "studio_ai", planEndsOn: null })
})

afterAll(async () => {
  await database.pool.end()
})

const add = (change: Partial<OwnStandardFields> = {}, actor = team.abla) =>
  addStandard({
    ctx: ctx(actor),
    input: { ...WELDS, ...change, workspaceId: team.id },
  })

const list = (actor = team.abla) =>
  listStandards({ ctx: ctx(actor), input: { workspaceId: team.id } })

async function edit(
  entryId: string,
  change: Partial<OwnStandardFields>,
  { actor = team.abla, changedAt }: { actor?: string; changedAt?: Date } = {}
) {
  const entry = (await list()).find(({ id }) => id === entryId)

  await changeStandard({
    ctx: ctx(actor),
    input: {
      ...WELDS,
      ...change,
      workspaceId: team.id,
      entryId,
      changedAt: changedAt ?? entry!.changedAt,
    },
  })
}

const remove = (entryId: string, actor = team.abla) =>
  removeStandard({
    ctx: ctx(actor),
    input: { workspaceId: team.id, entryId },
  })

const endPlan = () =>
  world.put(team.id, { plan: "studio_ai", planEndsOn: "2026-01-01" })

const linesOf = async (kind = "standard_") =>
  (
    await database
      .select()
      .from(workspaceLog)
      .where(eq(workspaceLog.workspaceId, team.id))
      .orderBy(asc(workspaceLog.createdAt))
  ).filter(({ action }) => action.startsWith(kind))

const errorsOf = async (run: Promise<unknown>) =>
  refusalOf(
    await run.then(
      () => new Error("saved"),
      (error: Error) => error
    )
  )?.errors

describe("adding", () => {
  it("saves the texts without the spaces around them, with a log line", async () => {
    const { id } = await add({ code: " WS-01 ", name: " Welds ", text: "  " })

    expect(await list(team.yaw)).toMatchObject([
      {
        id,
        code: "WS-01",
        name: "Welds",
        text: null,
        changedBy: "Abla Mensah",
      },
    ])

    const lines = await linesOf()

    expect(lines).toMatchObject([
      {
        action: "standard_added",
        actorId: team.abla,
        newValue: { id, code: "WS-01", name: "Welds", text: null },
      },
    ])
  })

  it("is only for the owner, on a plan that includes the library", async () => {
    await expect(add({}, team.yaw)).rejects.toMatchObject(ONLY_OWNER)
    await expect(add({}, team.lecturer)).rejects.toMatchObject(NOT_FOUND)
    await endPlan()
    await expect(add()).rejects.toMatchObject(NOT_INCLUDED)
    await world.put(team.id, { plan: "capstone_pro", planEndsOn: null })
    await expect(add()).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" })
    expect(await linesOf()).toEqual([])
  })

  it("checks the fields itself", async () => {
    expect(
      await errorsOf(add({ kind: "", name: "", usedFor: "", code: "-" }))
    ).toMatchObject({
      kind: ["Choose one."],
      name: ["Enter a name."],
      usedFor: ["Say what it is used for."],
      code: ["Use at least one letter or number."],
    })
  })

  it("refuses the same code, or the same name when neither has one", async () => {
    await add()
    expect(await errorsOf(add({ code: "ws 01" }))).toEqual({
      code: ["This library already has an entry with the code WS-01."],
    })
    await add({ code: "WS-011" })
    await add({ code: "", name: "Cassava moisture check" })
    expect(
      await errorsOf(add({ code: "", name: "cassava  Moisture-check" }))
    ).toEqual({
      name: ["This library already has an entry named Cassava moisture check."],
    })
    await add({ code: "CM-1", name: "Cassava moisture check" })
    // IMHOGEN has it too.
    await add({ code: "ISO 7010" })
    expect(await list()).toHaveLength(5)
  })

  it("lets two tabs add the same code only once", async () => {
    const results = await Promise.allSettled([add(), add(), add()])

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1
    )
    expect(await list()).toHaveLength(1)
  })

  it("stops at 200, also for two at once, until one is removed", async () => {
    const at = new Date()

    await database.insert(workspaceStandards).values(
      Array.from({ length: 199 }, (_, index) => ({
        workspaceId: team.id,
        kind: "method" as const,
        code: `N-${index}`,
        name: "One",
        usedFor: "Counting",
        addedBy: team.abla,
        addedAt: at,
        changedBy: team.abla,
        changedAt: at,
      }))
    )

    const results = await Promise.allSettled([
      add({ code: "A" }),
      add({ code: "B" }),
    ])

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1
    )
    await expect(add({ code: "C" })).rejects.toMatchObject({
      message: "A library holds at most 200 entries. Remove one first.",
    })
    await remove((await list())[0]!.id)
    await add({ code: "C" })
  })
})

describe("changing", () => {
  it("saves it with who and when, and the old and new values", async () => {
    const { id } = await add()

    await edit(id, { name: "Welds", text: "" })
    expect(await list()).toMatchObject([{ id, name: "Welds", text: null }])
    expect((await linesOf("standard_changed"))[0]).toMatchObject({
      oldValue: { id, name: WELDS.name, text: WELDS.text },
      newValue: { id, name: "Welds", text: null },
    })
  })

  it("writes nothing when nothing changed", async () => {
    const { id } = await add()
    const [before] = await list()

    await edit(id, { name: ` ${WELDS.name} ` })
    expect(await list()).toEqual([before])
    expect(await linesOf()).toHaveLength(1)
  })

  it("is refused from a page that is out of date, and for a removed entry", async () => {
    const { id } = await add()
    const { changedAt } = (await list())[0]!

    await edit(id, { name: "Welds" })
    await expect(
      edit(id, { name: "Seams" }, { changedAt })
    ).rejects.toMatchObject(CHANGED)
    await remove(id)
    await expect(
      edit(id, { name: "Seams" }, { changedAt })
    ).rejects.toMatchObject(CHANGED)
  })

  it("compares it with the others, and not with itself", async () => {
    const { id } = await add()

    await add({ code: "WS-02" })
    await edit(id, { code: "ws-01" })
    expect(await errorsOf(edit(id, { code: "ws02" }))).toEqual({
      code: ["This library already has an entry with the code WS-02."],
    })
  })

  it("is only for the owner, on a plan that includes the library", async () => {
    const { id } = await add()

    await expect(
      edit(id, { name: "Seams" }, { actor: team.yaw })
    ).rejects.toMatchObject(ONLY_OWNER)
    await endPlan()
    await expect(edit(id, { name: "Seams" })).rejects.toMatchObject(
      NOT_INCLUDED
    )
  })

  it("never reaches the entry of another workspace", async () => {
    const { id } = await add()
    const { changedAt } = (await list())[0]!
    const other = await world.addWorkspace(team.abla)

    await world.put(other, { plan: "studio_ai" })

    const input = { workspaceId: other, entryId: id }

    await expect(
      changeStandard({
        ctx: ctx(team.abla),
        input: { ...WELDS, name: "Seams", ...input, changedAt },
      })
    ).rejects.toMatchObject(CHANGED)
    await removeStandard({ ctx: ctx(team.abla), input })
    expect(await list()).toHaveLength(1)
  })
})

describe("removing", () => {
  it("keeps the row, marked, frees its code, and logs it once", async () => {
    const { id } = await add()

    await remove(id)
    await remove(id)
    expect(await list()).toEqual([])
    expect(await linesOf("standard_removed")).toMatchObject([
      { action: "standard_removed", oldValue: { id, code: "WS-01" } },
    ])

    const [row] = await database
      .select()
      .from(workspaceStandards)
      .where(eq(workspaceStandards.id, id))

    expect(row).toMatchObject({
      removedBy: team.abla,
      removedAt: expect.any(Date),
    })
    await add()
  })

  it("is only for the owner, also after the plan ended", async () => {
    const { id } = await add()

    await endPlan()
    await expect(remove(id, team.yaw)).rejects.toMatchObject(ONLY_OWNER)
    await expect(remove(id, team.lecturer)).rejects.toMatchObject(NOT_FOUND)
    expect(await list(team.yaw)).toHaveLength(1)
    await remove(id)
    expect(await list()).toEqual([])
  })
})

describe("reading for the open page", () => {
  const here = (
    actor: string,
    input: Parameters<typeof readStandardsHere>[0]["input"]
  ) => readStandardsHere({ ctx: ctx(actor), input })

  it("gives a member only what the panel shows", async () => {
    const { id } = await add()

    expect(await here(team.yaw, { workspaceId: team.id })).toEqual({
      name: "Cassava Washer Team 2026",
      entries: [{ key: id, ...WELDS, workspace: "Cassava Washer Team 2026" }],
    })
    await expect(
      here(team.lecturer, { workspaceId: team.id })
    ).rejects.toMatchObject(NOT_FOUND)
  })

  it("gives anyone on a project those of its workspace, and nobody else", async () => {
    await add()

    const projectId = await world.startProject(team.abla, team.id)

    await expect(here(team.lecturer, { projectId })).rejects.toMatchObject(
      NOT_FOUND
    )
    await database
      .insert(personProjectRoles)
      .values({ projectId, personId: team.lecturer, role: "SUP" })
    expect((await here(team.lecturer, { projectId })).entries).toHaveLength(1)

    // Another project of theirs, in another workspace, has none of them.
    const other = await world.addWorkspace(team.abla, "Other")

    await database
      .update(projectDetails)
      .set({ workspaceId: other })
      .where(eq(projectDetails.projectId, projectId))
    expect(await here(team.lecturer, { projectId })).toEqual({
      name: "Other",
      entries: [],
    })
  })

  it("names a workspace only while it has entries, on every plan", async () => {
    const name = () => nameWithStandards(database, team.id)

    expect(await name()).toBeUndefined()

    const { id } = await add()

    await endPlan()
    expect(await name()).toBe("Cassava Washer Team 2026")
    await remove(id)
    expect(await name()).toBeUndefined()
  })
})

describe("the database", () => {
  const row = () => ({
    workspaceId: team.id,
    kind: "standard" as const,
    name: "Welds",
    usedFor: "Welds",
    addedBy: team.abla,
    addedAt: new Date(),
    changedBy: team.abla,
    changedAt: new Date(),
  })

  it.each([
    ["code_length", { code: "a".repeat(41) }],
    ["name_length", { name: "a".repeat(121) }],
    ["used_for_length", { usedFor: "a".repeat(201) }],
    ["text_length", { text: "a".repeat(5001) }],
    ["removed", { removedAt: new Date() }],
  ])("refuses what breaks %s", async (constraint, change) => {
    await expect(
      database.insert(workspaceStandards).values({ ...row(), ...change })
    ).rejects.toMatchObject({
      cause: { constraint: `workspace_standards_${constraint}` },
    })
  })
})
