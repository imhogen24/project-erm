import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  auditLog,
  emailLog,
  files,
  notifications,
  personProjectRoles,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { NOT_CLEARED } from "@/lib/prototype-tests"
import {
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  MASTER_SPEC,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import "@/lib/tools"
import { sampleLifePhases } from "@/samples/brief"
import { sampleSpec } from "@/samples/spec"
import { createReviewWorld, withCell, type Team } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { checkImport, saveImport } from "./import-screen"
import { exportOf } from "./import-testing"
import { screenDataFile } from "./screen-data"

vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await onPlan("capstone_pro")
})

afterAll(async () => {
  await database.pool.end()
})

const onPlan = (
  plan: "academy_free" | "capstone_pro" | "studio_ai",
  planEndsOn: string | null = null
) => world.setWorkspace(team.workspace, { plan, planEndsOn })

const dataFile = z.looseObject({ payload: z.record(z.string(), z.json()) })

type File = z.output<typeof dataFile>

async function exported(toolId: string): Promise<File> {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  const { content } = await screenDataFile({
    ctx: ctx(team.kwaku),
    input: { recordId },
  })

  return dataFile.parse(JSON.parse(content.toString("utf8")))
}

// A file of a screen nobody has started, made as Export data makes one.
async function fileOf(toolId: string, values: JsonObject): Promise<File> {
  const [project] = await database
    .select({ requestId: projects.requestId })
    .from(projects)
    .where(eq(projects.id, team.id))

  const { payload } = exportOf(getTool(toolId)!, values)

  return {
    schema_version: 1,
    exported_at: NOW.toISOString(),
    project: { id: project!.requestId, title: "Peeler", route: "AC-PD" },
    phase: {
      workbook: "02A",
      title: "P1",
      state: "open",
      version: null,
      thesis_only: false,
    },
    tool_id: toolId,
    tool_name: toolId,
    fields: exportOf(getTool(toolId)!, values).fields,
    payload,
    worked_out: {},
    files: [],
    sha256_hash: "0".repeat(64),
  }
}

const check = (toolId: string, file: File, actor = team.kwaku) =>
  checkImport({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, content: JSON.stringify(file) },
  })

const save = (
  toolId: string,
  file: File,
  updatedAt: string | null,
  { actor = team.kwaku, fileName = "specs.json" } = {}
) =>
  saveImport({
    ctx: ctx(actor),
    input: {
      projectId: team.id,
      toolId,
      content: JSON.stringify(file),
      fileName,
      updatedAt,
    },
  })

async function checkedAt(toolId: string, file: File) {
  const answer = await check(toolId, file)

  if (answer.status !== "checked") {
    throw new Error(`Not checked: ${JSON.stringify(answer)}`)
  }

  return answer
}

// Checked and saved, as a student does it.
async function load(toolId: string, file: File) {
  const { updatedAt } = await checkedAt(toolId, file)

  expect(await save(toolId, file, updatedAt)).toEqual({ status: "saved" })
}

async function payloadOf(toolId: string): Promise<JsonObject> {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, team.id), eq(toolRecords.toolId, toolId))
    )

  return record!.payload
}

const withTarget = (file: File, target: number | string): File => ({
  ...file,
  payload: withCell(file.payload, "specifications", 0, { target }),
})

// Everything a save could leave behind.
async function traces() {
  return {
    records: await database.$count(toolRecords),
    lines: await database.$count(auditLog),
    told: await database.$count(notifications),
    emails: await database.$count(emailLog),
  }
}

const importLines = async () =>
  (
    await database
      .select()
      .from(auditLog)
      .where(eq(auditLog.projectId, team.id))
  ).filter(({ field }) => field === "import")

describe("checking a file", () => {
  it("shows what a save would do, and leaves nothing behind", async () => {
    await world.save(team, team.kwaku, MASTER_SPEC, sampleSpec)

    const file = withTarget(await exported(MASTER_SPEC), 180)
    const before = { traces: await traces(), now: await payloadOf(MASTER_SPEC) }

    expect(await check(MASTER_SPEC, file)).toMatchObject({
      status: "checked",
      toCorrect: [],
      changes: [
        {
          field: "specifications",
          changes: [
            {
              name: "DS-001",
              cells: [{ label: "Target Value", now: "180", was: "150" }],
            },
          ],
        },
      ],
    })
    expect({
      traces: await traces(),
      now: await payloadOf(MASTER_SPEC),
    }).toEqual(before)
  })

  it("makes no record on a screen nobody has started, and a save makes it", async () => {
    const file = await fileOf(LIFE_PHASE_ANALYSIS, sampleLifePhases)
    const before = await traces()
    const { updatedAt, changes } = await checkedAt(LIFE_PHASE_ANALYSIS, file)

    expect(updatedAt).toBeNull()
    expect(changes.length).toBeGreaterThan(0)
    expect(await traces()).toEqual(before)

    expect(await save(LIFE_PHASE_ANALYSIS, file, updatedAt)).toEqual({
      status: "saved",
    })
    expect(
      await currentRecordId(database, team.id, LIFE_PHASE_ANALYSIS)
    ).toBeDefined()
    expect(await importLines()).toHaveLength(1)
  })

  it("starts a screen from what it shows before anyone saves", async () => {
    const file = await fileOf(DESIGN_BRIEF, {})

    // Neither names nor answers the problem statement, which the project form gives.
    const { changes } = await checkedAt(DESIGN_BRIEF, {
      ...file,
      fields: [],
      payload: { primaryObjective: "Peel 150 kg/hr" },
    })

    expect(changes.map(({ field }) => field)).toEqual(["primaryObjective"])

    await load(DESIGN_BRIEF, {
      ...file,
      fields: [],
      payload: { primaryObjective: "Peel 150 kg/hr" },
    })
    expect((await payloadOf(DESIGN_BRIEF)).problemStatement).toBeTruthy()
  })
})

describe("saving a file", () => {
  beforeEach(async () => {
    await world.save(team, team.kwaku, MASTER_SPEC, sampleSpec)
  })

  it("keeps the changes in the log, and one line more that names the file", async () => {
    const long = `${"a".repeat(230)}.json`
    const file = withTarget(await exported(MASTER_SPEC), 180)
    const { updatedAt } = await checkedAt(MASTER_SPEC, file)

    expect(await importLines()).toEqual([])
    expect(
      await save(MASTER_SPEC, file, updatedAt, { fileName: long })
    ).toEqual({
      status: "saved",
    })

    const recordId = await currentRecordId(database, team.id, MASTER_SPEC)
    const lines = await importLines()

    expect(lines).toMatchObject([
      {
        recordId,
        actorId: team.kwaku,
        action: "updated",
        oldValue: null,
        newValue: long,
      },
    ])
    expect(lines[0]!.reason).toBe(`Imported from ${long}`.slice(0, 200))
    // And the change itself, as for typing, after the line of the first save.
    expect(
      (
        await database
          .select()
          .from(auditLog)
          .where(eq(auditLog.recordId, recordId!))
      ).filter(
        ({ field, action }) =>
          field === "payload.specifications" && action === "updated"
      )
    ).toHaveLength(1)
    expect(
      tableOf(await payloadOf(MASTER_SPEC), "specifications")[0]!.target
    ).toBe(180)
  })

  it("saves nothing of a file with one mistake, and names it in words", async () => {
    const good = withTarget(await exported(MASTER_SPEC), 180)

    const file = {
      ...good,
      payload: withCell(good.payload, "specifications", 1, { priority: "X" }),
    }

    const before = await payloadOf(MASTER_SPEC)
    const answer = await checkedAt(MASTER_SPEC, file)

    expect(answer).toMatchObject({
      changes: [],
      toCorrect: [
        {
          answer: "Master design specification, DS-002, F/S/W",
          problem: "Must be one of: F, S, W",
        },
      ],
    })
    expect(await save(MASTER_SPEC, file, answer.updatedAt)).toEqual(answer)
    expect(await payloadOf(MASTER_SPEC)).toEqual(before)
    expect(await importLines()).toEqual([])
  })

  it("names thousands of mistakes without holding up the server", async () => {
    const file = await exported(MASTER_SPEC)

    const specifications = Array.from({ length: 20_000 }, () => ({
      priority: "X",
    }))

    const started = performance.now()

    const { toCorrect } = await checkedAt(MASTER_SPEC, {
      ...file,
      payload: { ...file.payload, specifications },
    })

    // Naming the rows again for each mistake takes far longer.
    expect(performance.now() - started).toBeLessThan(15_000)
    expect(toCorrect).toHaveLength(20_000)
    expect(toCorrect.at(-1)).toEqual({
      answer: "Master design specification, Row 20000, F/S/W",
      problem: "Must be one of: F, S, W",
    })
  })

  it("takes a missing answer and a pick of a row that is gone, as a draft may", async () => {
    const good = await exported(MASTER_SPEC)

    const { toCorrect, changes } = await checkedAt(MASTER_SPEC, {
      ...good,
      payload: {
        ...withCell(good.payload, "specifications", 0, { unit: "" }),
        conflicts: [{ specs: "DS-099" }],
      },
    })

    expect(toCorrect).toEqual([])
    expect(changes).toHaveLength(2)
  })

  it("names an ID that is in the file twice", async () => {
    const file = await exported(MASTER_SPEC)
    const [first, ...rest] = tableOf(file.payload, "specifications")

    expect(
      await check(MASTER_SPEC, {
        ...file,
        payload: { ...file.payload, specifications: [first!, first!, ...rest] },
      })
    ).toMatchObject({
      changes: [],
      toCorrect: [
        {
          answer: expect.stringMatching(
            /^Master design specification, DS-001, /
          ),
          problem: "This ID is in the file twice.",
        },
      ],
    })
  })

  it("brings a removed row back under a new ID, with the conflict that names it", async () => {
    const file = await exported(MASTER_SPEC)

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) => ({
      ...payload,
      specifications: tableOf(payload, "specifications").filter(
        ({ id }) => id !== "DS-009"
      ),
    }))
    await load(MASTER_SPEC, file)

    const after = await payloadOf(MASTER_SPEC)

    expect(tableOf(after, "specifications").map(({ id }) => id)).toContain(
      "DS-022"
    )
    expect(tableOf(after, "conflicts")[0]!.specs).toBe("DS-022, DS-017")
  })

  it("saves nothing when someone else saved in between", async () => {
    const file = withTarget(await exported(MASTER_SPEC), 180)
    const { updatedAt } = await checkedAt(MASTER_SPEC, file)

    await world.editUnit(team, team.esi, "t/hr")

    const theirs = await payloadOf(MASTER_SPEC)

    expect(await save(MASTER_SPEC, file, updatedAt)).toEqual({
      status: "stale",
    })
    // As if there was no record when it was checked.
    expect(await save(MASTER_SPEC, file, null)).toEqual({ status: "stale" })
    expect(await payloadOf(MASTER_SPEC)).toEqual(theirs)
    expect(await importLines()).toEqual([])
  })

  it("saves nothing that changes nothing", async () => {
    const file = await exported(MASTER_SPEC)
    const answer = await checkedAt(MASTER_SPEC, file)

    expect(answer).toMatchObject({ changes: [], toCorrect: [], notTaken: [] })
    expect(await save(MASTER_SPEC, file, answer.updatedAt)).toEqual(answer)
    expect(await importLines()).toEqual([])
  })
})

describe("a locked column", () => {
  it("refuses the file in the words of its lock, and saves nothing", async () => {
    await database
      .insert(projectPhases)
      .values({ projectId: team.id, workbook: "02F", openedAt: NOW })
    await world.save(team, team.kwaku, TEST_VS_SPEC, {
      tests: [{ metric: "Peeling rate" }],
    })

    const file = await exported(TEST_VS_SPEC)

    const loaded = {
      ...file,
      payload: withCell(file.payload, "tests", 0, { measured: 170 }),
    }

    const before = await payloadOf(TEST_VS_SPEC)
    const { updatedAt } = await checkedAt(TEST_VS_SPEC, file)

    for (const answer of [
      await check(TEST_VS_SPEC, loaded),
      await save(TEST_VS_SPEC, loaded, updatedAt),
    ]) {
      expect(answer).toEqual({ status: "refused", message: NOT_CLEARED })
    }

    expect(await payloadOf(TEST_VS_SPEC)).toEqual(before)
  })
})

describe("files", () => {
  async function upload(projectId: string, name: string, contentType: string) {
    const [file] = await database
      .insert(files)
      .values({
        key: `import-${crypto.randomUUID()}`,
        name,
        contentType,
        storage: "uploadthing",
        size: 2048,
        uploadedBy: team.kwaku,
        projectId,
      })
      .returning()

    return fileReference(file!.id)
  }

  it("takes a drawing of this project by its name, and none of another", async () => {
    const other = await world.start(team.kwaku, team.workspace)

    const drawingIn = async (projectId: string) => ({
      scene: await upload(projectId, "canvas.json", "application/json"),
      image: await upload(projectId, "boundary.png", "image/png"),
    })

    const withDrawing = async (projectId: string) =>
      fileOf(DESIGN_BRIEF, { contextDiagram: await drawingIn(projectId) })

    const own = await checkedAt(DESIGN_BRIEF, await withDrawing(team.id))

    expect(own.notTaken).toEqual([])
    expect(
      own.changes.find(({ field }) => field === "contextDiagram")!.changes
    ).toEqual([{ note: "Added", cells: [{ now: "boundary.png" }] }])

    const theirs = await checkedAt(DESIGN_BRIEF, await withDrawing(other))

    expect(theirs.notTaken).toEqual([
      {
        answer: "System boundary & context diagram",
        why: "This file was not uploaded to this project.",
      },
    ])
    expect(theirs.changes.some(({ field }) => field === "contextDiagram")).toBe(
      false
    )
  })
})

describe("who may load a file", () => {
  async function bothRefused(actor: string, message: string | RegExp) {
    const file = await fileOf(DESIGN_BRIEF, { primaryObjective: "Peel" })
    const before = await traces()

    for (const answer of [
      await check(DESIGN_BRIEF, file, actor),
      await save(DESIGN_BRIEF, file, null, { actor }),
    ]) {
      expect(answer).toEqual({
        status: "refused",
        message: expect.stringMatching(message),
      })
    }

    expect(await traces()).toEqual(before)
  }

  const joinAs = (role: "Observer" | "CoSupervisor" | "Mentor" | "IMHOGEN") =>
    database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.yaw, role })

  it("lets any student of the team, on both paid plans", async () => {
    const file = await fileOf(DESIGN_BRIEF, { primaryObjective: "Peel" })

    expect(await check(DESIGN_BRIEF, file, team.abena)).toMatchObject({
      status: "checked",
    })
    await onPlan("studio_ai")
    expect(await check(DESIGN_BRIEF, file, team.esi)).toMatchObject({
      status: "checked",
    })
  })

  it("refuses a team on Academy Free, also once its plan has ended", async () => {
    const words = "Academy Free does not include data import."

    await onPlan("academy_free")
    await bothRefused(team.kwaku, words)

    await onPlan("capstone_pro", "2020-01-01")
    await bothRefused(team.kwaku, words)
  })

  it("refuses the supervisor, an observer, a co-supervisor and a stranger", async () => {
    await bothRefused(team.lecturer, /./)
    await bothRefused(team.yaw, /./)

    for (const role of ["Observer", "CoSupervisor", "Mentor"] as const) {
      await joinAs(role)
      await bothRefused(team.yaw, /./)
    }
  })

  it("refuses a phase in review, one that is not open and a closed project", async () => {
    await database
      .update(projectPhases)
      .set({ state: "in_review" })
      .where(eq(projectPhases.projectId, team.id))
    await bothRefused(team.kwaku, /./)

    await database
      .delete(projectPhases)
      .where(eq(projectPhases.projectId, team.id))
    await bothRefused(team.kwaku, /./)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The mill closed." },
    })
    await bothRefused(team.kwaku, /./)
  })

  it("answers for the file only to whoever may load it", async () => {
    const wrong: File = { payload: {} }

    expect(await check(DESIGN_BRIEF, wrong)).toEqual({
      status: "refused",
      message:
        "This is not a data file from Academy. Use Export, Data (JSON) to get one.",
    })
    await onPlan("academy_free")
    expect(await check(DESIGN_BRIEF, wrong)).toMatchObject({
      message: "Academy Free does not include data import.",
    })
  })
})
