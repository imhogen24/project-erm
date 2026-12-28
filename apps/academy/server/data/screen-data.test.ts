import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { currentRecordId } from "@imhogen/engine/records/screen"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  auditLog,
  files,
  people,
  personProfiles,
  personProjectRoles,
  projectPhases,
  projects,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import { approvedScreensRead } from "@/lib/live-values"
import { phaseOfRoute, routes } from "@/lib/project-routes"
import { screenData, type DataField, type ScreenData } from "@/lib/screen-data"
import {
  BELIEVE_AND_PUGH,
  DESIGN_BRIEF,
  FUNCTION_STRUCTURE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import {
  BRIEF,
  createReviewWorld,
  withCell,
  type Team,
} from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { payloadHash } from "./payload-hash"
import { screenDataFile, screenDataOf } from "./screen-data"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

const DOWNLOADED = new Date("2027-01-12T14:05:00Z")

const NOT_FOUND = "Page not found"

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

type Asked = { actor?: string; version?: string; now?: Date }

async function asked(
  toolId: string,
  { actor = team.kwaku, version, now = DOWNLOADED }: Asked = {}
) {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  return {
    ctx: ctx(actor),
    input: { recordId, ...(version !== undefined && { version }) },
    now,
  }
}

const dataOf = async (toolId: string, options?: Asked) =>
  (await screenDataOf(await asked(toolId, options))).data

const fileOf = async (toolId: string, options?: Asked) =>
  screenDataFile(await asked(toolId, options))

const tableIn = (values: JsonObject, key: string) =>
  z.array(z.record(z.string(), z.json())).parse(values[key])

async function approved() {
  await world.submitted(team)
  await world.approve(team, team.lecturer, { now: at(1) })
}

async function reopened() {
  await world.ask(team, team.kwaku, { now: at(2) })
  await world.reopen(team, team.lecturer, at(3))
}

async function addFile(
  name: string,
  contentType: string,
  projectId = team.id
): Promise<string> {
  const [file] = await database
    .insert(files)
    .values({
      key: `secret-storage-key-${name}`,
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

// How many IDs what a part holds is under, before the keys its columns name.
const idsAbove = new Map([
  ["byRow", 1],
  ["byItem", 1],
  ["byItemAndRow", 2],
])

const underIds = (
  value: JsonObject[string],
  levels: number
): JsonObject[string][] =>
  levels === 0
    ? [value]
    : Object.values(value instanceof Object ? value : {}).flatMap((each) =>
        underIds(each, levels - 1)
      )

// Every key that `fields` does not name, at any depth.
function unnamed(
  value: JsonObject[string],
  fields: DataField[],
  path = ""
): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((each) => unnamed(each, fields, path))
  }

  if (!(value instanceof Object)) {
    return []
  }

  return Object.entries(value).flatMap(([key, inner]) => {
    const field = fields.find((each) => each.key === key)

    return field
      ? unnamed(
          underIds(inner, idsAbove.get(field.type) ?? 0),
          field.columns ?? [],
          `${path}${key}.`
        )
      : [`${path}${key}`]
  })
}

describe("the file of a screen", () => {
  it("holds the keys in their order, the answers as stored and what was worked out", async () => {
    await approved()

    const { fileName, content } = await fileOf(MASTER_SPEC)
    const text = content.toString("utf8")
    const file = screenData.parse(JSON.parse(text))

    const [record] = await database
      .select()
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, MASTER_SPEC)
        )
      )

    expect(fileName).toBe("P1.6 Master Design Spec - Peeler.json")
    expect(text).toContain('\n  "schema_version": 1,\n')
    expect(
      Object.keys(z.record(z.string(), z.json()).parse(JSON.parse(text)))
    ).toEqual([
      "schema_version",
      "exported_at",
      "project",
      "phase",
      "tool_id",
      "tool_name",
      "fields",
      "payload",
      "worked_out",
      "files",
      "sha256_hash",
    ])
    expect(file).toMatchObject({
      exported_at: "2027-01-12T14:05:00.000Z",
      project: { title: "Peeler", route: "AC-PD" },
      phase: {
        workbook: "02A",
        title: "P1 Brief and specifications",
        state: "approved",
        version: 1,
        thesis_only: false,
      },
      tool_id: "02A-P1.6",
      tool_name: "P1.6 Master Design Spec",
      files: [],
    })
    expect(file.project.id).toMatch(/^IGA-20\d\d-\d{3}$/)

    const specifications = tableIn(file.payload, "specifications")

    expect(specifications).toEqual(record!.payload.specifications)
    expect(specifications).toHaveLength(21)
    expect(specifications[0]).toMatchObject({
      id: "DS-001",
      comparison: "At least",
      target: 150,
      priority: "F",
    })
    expect(tableIn(file.worked_out, "specifications")).toEqual(
      specifications.map(() => ({ complete: "Complete" }))
    )
    expect(file.worked_out).toMatchObject({
      specificationCount: "21",
      openConflictCount: "0",
    })
    expect(file.sha256_hash).toBe(payloadHash(file.payload))

    const table = file.fields.find(({ key }) => key === "specifications")

    expect(table).toMatchObject({
      label: "Master design specification",
      type: "table",
    })
    expect(table!.columns).toContainEqual({
      key: "target",
      label: "Target Value",
      type: "number",
    })
  })

  it("leaves out what nobody answered, and still says what it is", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      primaryObjective: "Peel.",
    })

    const { payload, worked_out, fields } = await dataOf(DESIGN_BRIEF)

    expect(payload.primaryObjective).toBe("Peel.")
    expect(payload).not.toHaveProperty("problemStatement")
    expect(worked_out).toEqual({})
    expect(fields.map(({ key }) => key)).toContain("problemStatement")
  })

  it("has one worked-out entry for each row it holds, in their order", async () => {
    await world.complete(team)

    const [first, second, ...rest] = tableIn(
      (await dataOf(LIFE_PHASE_ANALYSIS)).payload,
      "activities"
    )

    await world.save(team, team.kwaku, LIFE_PHASE_ANALYSIS, {
      activities: [first!, { lifePhase: second!.lifePhase! }, ...rest],
    })

    const { payload, worked_out } = await dataOf(LIFE_PHASE_ANALYSIS)
    const mapped = tableIn(worked_out, "activities")

    expect(mapped).toHaveLength(tableIn(payload, "activities").length)
    expect(mapped[0]).not.toEqual(mapped[1])
    expect(mapped[2]).toEqual(mapped[0])
  })

  it("has every worked-out cell of a row, whoever works it out", async () => {
    await approved()
    await world.fillConcepts(team)

    const { worked_out } = await dataOf(FUNCTION_STRUCTURE)
    const evoked = tableIn(worked_out, "evokedFunctions")

    expect(evoked).toHaveLength(6)

    for (const row of evoked) {
      expect(row).toMatchObject({ verbNoun: "OK", status: "Mapped" })
    }
  })

  it("has the grids of the concepts, with every worked-out value named", async () => {
    await approved()
    await world.fillConcepts(team)

    const { fields, payload, worked_out } = await dataOf(BELIEVE_AND_PUGH)

    expect(payload.pugh).toMatchObject({
      cells: { C1: { "1": { score: expect.any(Number) } } },
    })
    expect(worked_out).toMatchObject({
      believe: {
        foot: { meaning: { items: { C1: { across: "Highly reliable" } } } },
      },
      pugh: {
        cells: { C1: { "1": { weighted: expect.any(String) } } },
        foot: { total: { items: { C1: { weighted: "4.79" } } } },
      },
    })
    expect(tableIn(worked_out, "result")).toHaveLength(3)
    expect(unnamed(payload, fields)).toEqual([])
    expect(unnamed(worked_out, fields)).toEqual([])
  })

  it("takes a value from another screen, as it is shown now", async () => {
    await approved()
    await world.save(team, team.kwaku, TRANSFORMATION, {
      stages: [{ name: "Peel" }],
    })

    expect((await dataOf(TRANSFORMATION)).payload.primaryObjective).toBe(
      BRIEF.primaryObjective
    )
  })

  it("names the files and both parts of a drawing, never where they are stored", async () => {
    const scene = await addFile("boundary.json", "application/json")
    const image = await addFile("boundary.png", "image/png")

    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      contextDiagram: { scene, image },
    })

    const brief = await dataOf(DESIGN_BRIEF)

    expect(brief.payload.contextDiagram).toEqual({ scene, image })
    expect(brief.files).toEqual([
      { ref: scene, name: "boundary.json", type: "application/json" },
      { ref: image, name: "boundary.png", type: "image/png" },
    ])

    const photo = await addFile("field-visit.jpg", "image/jpeg")

    await world.openParts(team, {
      parts: [
        {
          partNumber: "COTS-BLT-1",
          name: "Belt",
          subAssembly: "Drive Assy",
          level: "L2",
          quantity: 3,
          makeBuy: "Buy",
          material: "Rubber",
          unitMass: 0.1,
          unitCost: 450,
          document: photo,
        },
        {
          partNumber: "COTS-BLT-2",
          name: "Spare Belt",
          subAssembly: "Drive Assy",
          level: "L2",
          quantity: 1,
          makeBuy: "Buy",
          material: "Rubber",
          unitMass: 0.1,
          unitCost: 450,
          document: photo,
        },
      ],
    })

    const parts = await dataOf("02E-P6.1")

    expect(parts.files).toEqual([
      { ref: photo, name: "field-visit.jpg", type: "image/jpeg" },
    ])
    expect(tableIn(parts.payload, "parts")[0]).toMatchObject({ unitCost: 450 })
    expect(tableIn(parts.worked_out, "parts")[0]).toMatchObject({
      totalCost: "GHS 1,350.00",
    })

    for (const toolId of [DESIGN_BRIEF, "02E-P6.1"]) {
      const text = (await fileOf(toolId)).content.toString("utf8")

      expect(text).not.toContain("secret-storage-key")
      expect(text).not.toMatch(/https?:|uploadthing/)
    }
  })

  it("holds no person's email, phone or part in the work, and nothing hidden", async () => {
    await approved()

    const everyone = await database
      .selectDistinct({ name: people.name, email: people.email })
      .from(people)
      .innerJoin(personProjectRoles, eq(personProjectRoles.personId, people.id))
      .where(eq(personProjectRoles.projectId, team.id))

    const phones = await database
      .select({ phone: personProfiles.phone })
      .from(personProfiles)

    expect(everyone.length).toBeGreaterThan(2)
    expect(phones.length).toBeGreaterThan(0)

    for (const toolId of [DESIGN_BRIEF, LIFE_PHASE_REQS, MASTER_SPEC]) {
      const text = (await fileOf(toolId)).content.toString("utf8")

      for (const { name, email } of everyone) {
        expect(text).not.toContain(name)
        expect(text).not.toContain(email)
      }

      for (const { phone } of phones) {
        expect(text).not.toContain(phone)
      }

      expect(text).not.toMatch(/lastSpecification|lastConflict|lastRequirement/)
    }

    const [spec] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(eq(toolRecords.toolId, MASTER_SPEC))

    // It is there to be left out.
    expect(spec!.payload).toHaveProperty("lastSpecification")
  })
})

describe("the hash", () => {
  it("is the same a day later, and not for two rows swapped or another number", async () => {
    await world.complete(team)

    const first = await dataOf(MASTER_SPEC)
    const later = await dataOf(MASTER_SPEC, { now: at(24 * 60) })

    expect(later.sha256_hash).toBe(first.sha256_hash)
    expect(later.exported_at).not.toBe(first.exported_at)
    expect({ ...later, exported_at: "" }).toEqual({ ...first, exported_at: "" })

    const ofSpec = and(
      eq(toolRecords.projectId, team.id),
      eq(toolRecords.toolId, MASTER_SPEC)
    )

    const [stored] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(ofSpec)

    const { payload } = stored!

    const [one, two, ...rest] = tableIn(payload, "specifications")

    // The form never moves a row, so it is done by hand.
    const store = (specifications: JsonObject[]) =>
      database
        .update(toolRecords)
        .set({ payload: { ...payload, specifications } })
        .where(ofSpec)

    await store([two!, one!, ...rest])
    expect((await dataOf(MASTER_SPEC)).sha256_hash).not.toBe(first.sha256_hash)

    await store([one!, two!, ...rest])
    expect((await dataOf(MASTER_SPEC)).sha256_hash).toBe(first.sha256_hash)

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 0, { target: 151 })
    )
    expect((await dataOf(MASTER_SPEC)).sha256_hash).not.toBe(first.sha256_hash)
  })
})

describe("the phase it says", () => {
  const phaseOf = async (options?: Asked) => {
    const { state, version, thesis_only } = (
      await dataOf(DESIGN_BRIEF, options)
    ).phase

    return [state, version, thesis_only]
  }

  it("follows the phase through its review and a change", async () => {
    await world.complete(team)
    expect(await phaseOf()).toEqual(["open", null, false])

    await world.signAll(team)
    await world.submit(team, team.kwaku)
    expect(await phaseOf()).toEqual(["in_review", null, false])

    await world.sendBack(team, team.lecturer)
    expect(await phaseOf()).toEqual(["open", null, false])

    await world.signAll(team)
    await world.submit(team, team.kwaku)
    await world.approve(team, team.lecturer, { now: at(1) })
    expect(await phaseOf()).toEqual(["approved", 1, false])

    await reopened()
    expect(await phaseOf()).toEqual(["open", null, false])
    expect(await phaseOf({ version: "1" })).toEqual(["approved", 1, false])

    await world.submitAgain(team, at(4))
    expect(await phaseOf()).toEqual(["in_review", null, false])

    await world.approve(team, team.lecturer, { now: at(5) })
    expect(await phaseOf()).toEqual(["approved", 2, false])
    expect(await phaseOf({ version: "1" })).toEqual(["approved", 1, false])
  })
})

describe("an earlier version", () => {
  it("stays the same file, whatever changes on any screen or in a limit", async () => {
    await approved()
    await reopened()

    const { fileName } = await fileOf(DESIGN_BRIEF, { version: "1" })
    const before = await dataOf(MASTER_SPEC, { version: "1" })
    const brief = await dataOf(DESIGN_BRIEF, { version: "1" })

    expect(fileName).toBe("P1.1 Design Brief - Peeler - version 1.json")

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 0, { target: 180 })
    )
    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) =>
      withCell(payload, "requirements", 0, { statement: "Peel 999 kg/hr." })
    )
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      primaryObjective: "Deliver >=180 kg/hr.",
    })
    await world.setLimit(team, "budget_cap", "5000")
    await world.submitAgain(team, at(6))
    await world.approve(team, team.lecturer, { now: at(7) })

    expect(await dataOf(MASTER_SPEC, { version: "1" })).toEqual(before)
    expect(await dataOf(DESIGN_BRIEF, { version: "1" })).toEqual(brief)

    const now = await dataOf(DESIGN_BRIEF)

    expect(now.payload.primaryObjective).toBe("Deliver >=180 kg/hr.")
    expect(now.sha256_hash).not.toBe(brief.sha256_hash)
  })
})

describe("every registered screen", () => {
  // Something in every cell a person fills in.
  function sampleOf(each: Field | Column): JsonObject[string] {
    switch (each.type) {
      case "number":
      case "currency":
      case "percentage": {
        return 2
      }

      case "boolean": {
        return true
      }

      case "table": {
        const one = Object.fromEntries(
          each.columns.map((column) => [column.key, sampleOf(column)])
        )

        return [one, one]
      }

      case "drawing": {
        return { scene: "file:none", image: "file:none" }
      }

      case "itemGrid": {
        const own = Object.fromEntries(
          [...each.before, ...each.after].map(({ key, type }) => [
            key,
            type === "percentage" ? 50 : "x",
          ])
        )

        const cells = Object.fromEntries(
          each.cells.flatMap(({ key, type }) =>
            type === "worked"
              ? []
              : [[key, type === "pick" ? { letter: "A", text: "x" } : 1]]
          )
        )

        return {
          ...("added" in each.rows && { rows: ["1", "2"] }),
          own: { "1": own },
          cells: { C1: { "1": cells } },
        }
      }

      default: {
        return "x"
      }
    }
  }

  it.each(registeredTools.map(({ id }) => id))(
    "%s fits the format, with every key described",
    async (toolId) => {
      const tool = getTool(toolId)!

      const { track } = Object.entries(routes)
        .map(([key, route]) => ({ key, track: route.track }))
        // A new line, not an existing one, which leaves chapters of its thesis out.
        .findLast(({ track: of }) => phaseOfRoute(of, tool.workbook))!

      await database
        .update(projects)
        .set({ serviceTrack: track })
        .where(eq(projects.id, team.id))

      const phase = phaseOfRoute(track, tool.workbook)!

      await database
        .insert(projectPhases)
        .values({ projectId: team.id, workbook: phase.workbook, openedAt: NOW })
        .onConflictDoNothing()

      await world.save(team, team.kwaku, toolId, {})

      // A table that follows another screen has only the rows that screen has.
      for (const field of tool.fields) {
        const from = field.type === "table" ? field.rowsFrom : undefined

        if (from?.tool) {
          const source = await world.save(team, team.kwaku, from.tool, {})

          await database
            .update(toolRecords)
            .set({
              payload: { [from.field]: [{ [from.keyedBy]: "x" }] },
              // The last phase reads only what was approved.
              ...(approvedScreensRead(toolId).includes(from.tool) && {
                state: "locked",
              }),
            })
            .where(eq(toolRecords.id, source.id))

          if (approvedScreensRead(toolId).includes(from.tool)) {
            await database
              .update(projectPhases)
              .set({ state: "approved", approvedAt: NOW })
              .where(
                and(
                  eq(projectPhases.projectId, team.id),
                  eq(
                    projectPhases.workbook,
                    phaseOfRoute(track, getTool(from.tool)!.workbook)!.workbook
                  )
                )
              )
          }
        }
      }

      const payload = Object.fromEntries(
        tool.fields.map((field) => [field.key, sampleOf(field)])
      )

      await database
        .update(toolRecords)
        .set({ payload })
        .where(
          and(
            eq(toolRecords.projectId, team.id),
            eq(toolRecords.toolId, toolId)
          )
        )

      const file: ScreenData = screenData.parse(
        JSON.parse((await fileOf(toolId)).content.toString("utf8"))
      )

      expect(unnamed(file.payload, file.fields)).toEqual([])
      expect(unnamed(file.worked_out, file.fields)).toEqual([])

      // A chart of a table repeats what the table says, and fixed text is no answer. One
      // of a list the app works out has that list.
      const seen = tool.fields.filter(
        (field) =>
          !field.hidden &&
          // Nothing finished here, so the list such a table follows is empty.
          !(field.type === "table" && field.leftOutWhenEmpty) &&
          (field.type !== "diagram" ||
            (field.kind === "chart" && field.worksFrom !== undefined)) &&
          field.type !== "instruction"
      )

      expect(file.fields.map(({ key }) => key)).toEqual(
        seen.map(({ key }) => key)
      )
      // Nothing a person can answer is lost on the way.
      expect(Object.keys(file.payload)).toEqual(
        expect.arrayContaining(
          seen
            .filter(
              (field) =>
                field.type !== "diagram" &&
                !field.systemFilled &&
                !field.inherited &&
                // A grid the app works out whole.
                !(
                  field.type === "itemGrid" &&
                  [...field.before, ...field.after, ...field.cells].every(
                    ({ type }) => type === "worked"
                  )
                )
            )
            .map(({ key }) => key)
        )
      )
    }
  )
})

describe("who gets it", () => {
  async function addPersonAs(role: Role, projectId = team.id) {
    const personId = await world.addPerson(
      role,
      `${role}@x.example`.toLowerCase()
    )

    await database
      .insert(personProjectRoles)
      .values({ personId, projectId, role })

    return personId
  }

  const answerTo = async (actor: string) =>
    dataOf(DESIGN_BRIEF, { actor }).then(
      ({ tool_name }) => tool_name,
      (error: Error) => error.message
    )

  it("everyone on the project, also a supervisor not confirmed and once it is closed", async () => {
    await world.complete(team)

    const everyone = [
      team.kwaku,
      team.esi,
      team.lecturer,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]

    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))

    for (const actor of everyone) {
      expect(await answerTo(actor)).toBe("P1.1 Design Brief")
    }

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
      now: at(1),
    })

    for (const actor of everyone) {
      expect(await answerTo(actor)).toBe("P1.1 Design Brief")
    }
  })

  it("nobody else, IMHOGEN's staff and a person on another project included", async () => {
    await world.complete(team)

    const other = await world.start(
      team.yaw,
      await world.addWorkspace(team.yaw, "Other")
    )

    for (const actor of [
      team.yaw,
      await addPersonAs("Mentor", other),
      team.ama,
      team.akua,
    ]) {
      expect(await answerTo(actor)).toBe(NOT_FOUND)
    }
  })
})

describe("what is not there", () => {
  const refusalOf = (recordId: string, version?: string) =>
    screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId, ...(version !== undefined && { version }) },
    }).then(
      () => "It was not refused",
      (error: Error) => error.message
    )

  const recordOf = async (toolId: string) =>
    (await currentRecordId(database, team.id, toolId))!

  it("no such record, a void one, and one of a phase that never opened", async () => {
    await approved()
    await world.save(team, team.kwaku, TRANSFORMATION, {
      stages: [{ name: "Peel" }],
    })

    const concept = await recordOf(TRANSFORMATION)
    const brief = await recordOf(DESIGN_BRIEF)

    expect(await refusalOf(crypto.randomUUID())).toBe(NOT_FOUND)
    expect(await refusalOf("1")).toBe(NOT_FOUND)
    expect(await refusalOf(concept)).toBe("It was not refused")
    expect(await refusalOf(brief)).toBe("It was not refused")

    await database
      .delete(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02B")
        )
      )
    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(eq(toolRecords.id, brief))

    expect(await refusalOf(concept)).toBe(NOT_FOUND)
    expect(await refusalOf(brief)).toBe(NOT_FOUND)
  })

  it("a version that is not under Earlier versions, or is no whole number", async () => {
    await approved()

    const recordId = await recordOf(DESIGN_BRIEF)

    expect(await refusalOf(recordId, "1")).toBe(NOT_FOUND)

    await reopened()

    expect(await refusalOf(recordId, "1")).toBe("It was not refused")

    for (const version of ["2", "0", "", "1.0", "01", "-1", "one", "1,1"]) {
      expect(await refusalOf(recordId, version), version).toBe(NOT_FOUND)
    }
  })
})

it("changes nothing and writes no log line", async () => {
  await world.complete(team)

  const everything = async () => ({
    records: await world.records(team),
    log: (await database.select().from(auditLog)).length,
    access: await world.accessLines(team.id),
  })

  const before = await everything()

  await fileOf(DESIGN_BRIEF)

  expect(await everything()).toEqual(before)
})
