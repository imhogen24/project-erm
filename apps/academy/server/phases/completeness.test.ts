import {
  addComment,
  listComments,
  resolveComment,
} from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { currentRecordId } from "@imhogen/engine/records/screen"
import type { FieldError } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { count, eq, inArray } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  meetingMinutes,
  minutesItems,
  personProjectRoles,
  phaseSignatures,
  projectPhases,
  toolRecords,
  type Role,
} from "@/db/schema"
import { startingLimits } from "@/lib/project-limits"
import {
  ASSY_TREE,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  MASTER_BOM,
  MASTER_SPEC,
  MORPH_MATRIX,
  PROBLEM_FILTER,
  toolTitle,
} from "@/lib/tool-id"
import { sampleSpec } from "@/samples/spec"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { wrongAnswersOf } from "./phase-work"
import { readCompleteness } from "./read-completeness"
import {
  BRIEF,
  createReviewWorld,
  partsWith,
  withCell,
  type Team,
} from "./testing"

vi.setConfig({ testTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
})

afterAll(async () => {
  await database.pool.end()
})

const check = (actor: string = team.kwaku, workbook = "02A") =>
  readCompleteness({
    ctx: ctx(actor),
    input: { projectId: team.id, workbook },
  })

const NOT_THERE = { code: "NOT_FOUND" }

const gaps = async () => {
  await world.save(team, team.kwaku, DESIGN_BRIEF, {
    ...BRIEF,
    successCriteria: "",
    backgroundContext: "TBD",
  })
  await world.save(
    team,
    team.kwaku,
    MASTER_SPEC,
    withCell(
      withCell(sampleSpec, "specifications", 3, { unit: "" }),
      "specifications",
      4,
      { method: "Test rig TBC" }
    )
  )
}

const addPerson = async (role: Role, name: string) => {
  const id = await world.addPerson(
    name,
    `${role.toLowerCase()}@x.example`,
    "lecturer"
  )

  await database
    .insert(personProjectRoles)
    .values({ projectId: team.id, personId: id, role })

  return id
}

describe("the lists", () => {
  it("name each missing answer, and each screen nobody started", async () => {
    await gaps()

    const { missing } = await check()

    const of = (screen: string) =>
      missing
        .filter((each) => each.screen === screen)
        .map(({ answer, problem }) => [answer, problem])

    expect(of("P1.1 Design Brief")).toEqual([["Success Criteria", "Required"]])
    expect(of("P1.6 Master Design Spec")).toContainEqual([
      "Master design specification, DS-004, Unit",
      "Required",
    ])
    // Each leads to its answer, not to the top of its screen.
    expect(
      missing.find(({ answer }) => answer.endsWith("DS-004, Unit"))?.path
    ).toBe(
      `/projects/${team.id}/tools/${MASTER_SPEC}?missing=specifications.3.unit`
    )
    expect(
      missing.filter(({ path }) => path.endsWith(`/tools/${CYCLE_PLAN}`))
    ).toEqual([
      {
        screen: toolTitle({
          toolId: CYCLE_PLAN,
          name: getTool(CYCLE_PLAN)!.name,
        }),
        path: `/projects/${team.id}/tools/${CYCLE_PLAN}`,
        answer: "-",
        problem: "Not started",
      },
    ])
  })

  it("lose a row once it is filled in, as the phase page counts one less", async () => {
    await gaps()

    const wrongNow = async () =>
      (await world.view(team, team.kwaku)).screens.find(
        ({ toolId }) => toolId === MASTER_SPEC
      )!.wrong

    const before = await wrongNow()

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 3, { unit: "mm" })
    )

    expect(await wrongNow()).toBe(before - 1)
    expect((await check()).missing.map(({ answer }) => answer)).not.toContain(
      "Master design specification, DS-004, Unit"
    )
  })

  it("say the project's limit where the screen does, and not Required beside it", async () => {
    await world.openParts(team, partsWith(0))

    const { missing } = await check(team.kwaku, "02E")

    expect(
      missing
        .filter(({ path }) => path.includes(`/tools/${MASTER_BOM}?`))
        .map(({ answer, problem }) => [answer, problem])
    ).toEqual([["Parts, BOM-19, Unit Cost (GHS)", "Enter a number above 0."]])
  })

  it.each<{
    what: string
    toolId: string
    payload: JsonObject
    at: Omit<FieldError, "message">
    message: string
  }>([
    {
      what: "a cell with its reason, and not Required too",
      toolId: ASSY_TREE,
      payload: { nodes: [{ id: "N-01" }] },
      at: { field: "nodes", row: 0, column: "parent" },
      message: 'Pick "-" for the node that is the whole machine.',
    },
    {
      what: "a table with its reason, and not Required too",
      toolId: PROBLEM_FILTER,
      payload: { problems: [] },
      at: { field: "problems" },
      message: "Add at least 3 rows.",
    },
    {
      what: "a table with both its reasons in one message",
      toolId: MORPH_MATRIX,
      payload: { matrix: [] },
      at: { field: "matrix" },
      message:
        "The weights total 0.0%. They must total 100%. Add at least 8 rows.",
    },
  ])("say $what, once", async ({ toolId, payload, at, message }) => {
    const [record] = await database
      .insert(toolRecords)
      .values({ projectId: team.id, toolId, payload })
      .returning()

    const { errors } = await database.transaction((transaction) =>
      wrongAnswersOf(transaction, record!, {
        limits: startingLimits,
        records: { [toolId]: payload },
      })
    )

    expect(
      errors.filter(
        ({ field, row, column }) =>
          field === at.field && row === at.row && column === at.column
      )
    ).toEqual([{ ...at, message }])
  })

  it("have what looks unfinished, by kind and by screen", async () => {
    await gaps()

    const coSupervisor = await addPerson("CoSupervisor", "Dr. Yaw Boadu")

    const recordOf = async (toolId: string) =>
      (await currentRecordId(database, team.id, toolId))!

    const comment = async (toolId: string, row?: string) =>
      addComment({
        ctx: ctx(coSupervisor),
        input: {
          recordId: await recordOf(toolId),
          body: "Which one?",
          ...(row && { row: { field: "specifications", key: row } }),
        },
      })

    await comment(MASTER_SPEC, "DS-004")
    await comment(DESIGN_BRIEF)

    const { worthALook } = await check()
    const said = worthALook.map(({ where, what }) => [where, what])

    expect(said.slice(0, 3)).toEqual([
      ["P1.1 Design Brief", 'Background Context: says "TBD"'],
      [
        "P1.6 Master Design Spec",
        'Master design specification, DS-005, Verification Method: says "TBC"',
      ],
      ["P1.1 Design Brief", "System boundary & context diagram: empty"],
    ])
    expect(said.slice(-2)).toEqual([
      ["P1.1 Design Brief", "Comment by Dr. Yaw Boadu"],
      ["P1.6 Master Design Spec", "Comment by Dr. Yaw Boadu on DS-004"],
    ])

    const recordId = await recordOf(MASTER_SPEC)

    const [thread] = (await listComments({
      ctx: ctx(coSupervisor),
      input: { recordId },
    }))!

    expect(worthALook.at(-1)!.path).toBe(
      `/projects/${team.id}/tools/${MASTER_SPEC}#comment-${thread!.id}`
    )

    // A resolved one is not open.
    await resolveComment({
      ctx: ctx(team.kwaku),
      input: { commentId: thread!.id },
    })
    expect((await check()).worthALook.at(-1)!.what).toBe(
      "Comment by Dr. Yaw Boadu"
    )
  })

  it("have the open tasks of finished minutes of this phase, last", async () => {
    const minutes = async (title: string, workbook: "02A" | null = "02A") => {
      const [made] = await database
        .insert(meetingMinutes)
        .values({
          projectId: team.id,
          title,
          form: "MIN_TEAM_SYNC",
          workbook,
          createdBy: team.kwaku,
          createdAt: NOW,
          savedAt: NOW,
          personNames: { [team.esi]: "Esi Mansah (PL, DE)" },
        })
        .returning()

      return made!.id
    }

    const task = (
      minutesId: string,
      id: string,
      values: Partial<typeof minutesItems.$inferInsert> = {}
    ) =>
      database.insert(minutesItems).values({
        minutesId,
        id,
        kind: "task",
        place: Number(id.slice(-1)),
        statement: "Measure the drum",
        reason: "",
        status: "In progress",
        ...values,
      })

    const huddle = await minutes("Huddle")
    const ofProject = await minutes("Of the project", null)

    await task(huddle, "ACT-02", { personId: team.esi })
    await task(huddle, "ACT-03", { status: "Resolved", resolvedAt: NOW })
    await task(huddle, "ACT-04")
    await task(ofProject, "ACT-06")
    await task(await minutes("Draft"), "ACT-05")

    // Their lines are kept from now on, so they were written first.
    await database
      .update(meetingMinutes)
      .set({ state: "finalized", finalizedAt: NOW, finalizedBy: team.kwaku })
      .where(inArray(meetingMinutes.id, [huddle, ofProject]))

    expect((await check()).worthALook).toEqual(
      [
        "Task ACT-02: Measure the drum, Esi Mansah",
        "Task ACT-04: Measure the drum",
      ].map((what) => ({
        where: "Huddle",
        isMinutes: true,
        path: `/projects/${team.id}/phases/02A/completeness?minutes=${huddle}`,
        what,
      }))
    )
  })
})

describe("who opens it", () => {
  it("is every student, and nobody else on the project", async () => {
    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect((await world.view(team, student)).may.checkCompleteness).toBe(true)
      expect((await check(student)).phase.workbook).toBe("02A")
    }

    const others = [team.lecturer]

    for (const role of ["CoSupervisor", "Observer", "Mentor"] as const) {
      others.push(await addPerson(role, `A ${role}`))
    }

    for (const other of others) {
      expect((await world.view(team, other)).may.checkCompleteness).toBe(false)
      await expect(check(other)).rejects.toMatchObject(NOT_THERE)
    }

    await expect(check(team.yaw)).rejects.toMatchObject(NOT_THERE)
  })

  it("needs the plan, an open phase of the route and an active project", async () => {
    await expect(check(team.kwaku, "02B")).rejects.toMatchObject(NOT_THERE)
    await expect(check(team.kwaku, "03A")).rejects.toMatchObject(NOT_THERE)
    await expect(check(team.kwaku, "nonsense")).rejects.toMatchObject(NOT_THERE)

    const refusedNow = async () => {
      expect((await world.view(team, team.kwaku)).may.checkCompleteness).toBe(
        false
      )
      await expect(check()).rejects.toMatchObject(NOT_THERE)
    }

    await world.setWorkspace(team.workspace, { planEndsOn: "2026-01-01" })
    await refusedNow()
    await world.setWorkspace(team.workspace, {
      plan: "academy_free",
      planEndsOn: null,
    })
    await refusedNow()
    await world.setWorkspace(team.workspace, { plan: "studio_ai" })
    await check()

    for (const state of ["in_review", "approved"] as const) {
      await database
        .update(projectPhases)
        .set({ state, approvedAt: state === "approved" ? NOW : null })
        .where(eq(projectPhases.projectId, team.id))
      await refusedNow()
    }

    await database
      .update(projectPhases)
      .set({ state: "open", approvedAt: null })
      .where(eq(projectPhases.projectId, team.id))
    await check()
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop here." },
    })
    await refusedNow()
  })
})

it("changes nothing, and a complete phase has nothing missing and can be submitted", async () => {
  await world.complete(team)
  await world.signAll(team)

  const stored = async () => ({
    records: await world.records(team),
    signatures: (
      await database.select({ all: count() }).from(phaseSignatures)
    )[0],
    audit: (await database.select({ all: count() }).from(auditLog))[0],
  })

  const before = await stored()

  expect((await check()).missing).toEqual([])
  expect(await stored()).toEqual(before)
  await world.submit(team, team.kwaku)
  expect(await world.phaseState(team)).toBe("in_review")
})
