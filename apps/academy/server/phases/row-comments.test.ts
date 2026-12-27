import { commentRowsOf } from "@imhogen/engine/comments/comment-rows"
import {
  addComment,
  listComments,
  resolveComment,
} from "@imhogen/engine/comments/comments"
import { mentionable } from "@imhogen/engine/comments/mentionable"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { defineApp } from "@imhogen/engine/app-definition"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import {
  people,
  personProjectRoles,
  projectPhases,
  recordComments,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import {
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
} from "@/lib/tool-id"
import { academyApp } from "@/server/app-definition"
import { closeProject } from "@/server/projects/close-project"

import { NOW } from "@/server/projects/testing"

import { createReviewWorld, refused, type Team } from "./testing"

const GONE = "That row is no longer there. Reload the page."

const world = createReviewWorld()

const { database, ctx } = world

// 45 characters.
const LONG = "Cheap to build in the workshop of the college"

const MATRIX = "02C-T1"

const SYNTHESIS = "02C-T2"

// Two screens as those of the second phase will be: one keeps an ID for each row,
// and the other takes its rows from it and has a grid of fixed criteria.
beforeAll(() => {
  const rights = academyApp.access.matrix[DESIGN_BRIEF]!

  defineApp({
    ...academyApp,
    access: {
      ...academyApp.access,
      matrix: {
        ...academyApp.access.matrix,
        [MATRIX]: rights,
        [SYNTHESIS]: rights,
      },
    },
  })
  registerTool(
    defineTool({
      id: MATRIX,
      name: "Morph Matrix",
      workbook: "02C",
      tier: "both",
      fields: [
        {
          key: "functions",
          label: "Functions",
          type: "table",
          columns: [
            {
              key: "id",
              label: "ID",
              type: "text",
              numbered: { prefix: "MR-", digits: 2, keptIn: "lastFunction" },
            },
            { key: "name", label: "Function", type: "text" },
          ],
        },
        {
          key: "lastFunction",
          label: "Last function",
          type: "number",
          systemFilled: true,
          hidden: true,
        },
      ],
    })
  )
  registerTool(
    defineTool({
      id: SYNTHESIS,
      name: "Concept Synthesis",
      workbook: "02C",
      tier: "both",
      fields: [
        {
          key: "path",
          label: "Morph Option Path",
          type: "table",
          rowsFrom: { tool: MATRIX, field: "functions", keyedBy: "id" },
          columns: [
            { key: "id", label: "ID", type: "text", systemFilled: true },
            { key: "pick", label: "Pick", type: "text" },
          ],
        },
        {
          key: "believe",
          label: "Believe Matrix",
          type: "scoreGrid",
          rowLabel: "Criterion",
          rows: ["Safe", "Easy to clean", LONG],
          groupName: "concept",
          groupsName: "Concepts",
          groupsFrom: {
            tool: SYNTHESIS,
            field: "path",
            conceptName: "concept",
          },
          scores: [
            { key: "knowledge", label: "K", min: 0, max: 1, decimals: 2 },
            { key: "confidence", label: "C", min: 0, max: 1, decimals: 2 },
          ],
          believe: {
            label: "Believe",
            knowledge: "knowledge",
            confidence: "confidence",
          },
          totalLabel: "Total",
          summary: {
            label: "Result",
            idLabel: "Concept",
            scoreLabel: "Score",
            bands: { label: "Risk", ranges: [{ meaning: "High" }] },
            decision: {
              label: "Decision",
              options: ["Selected", "Rejected"],
              exactlyOne: "Selected",
            },
            remarks: { label: "Remarks" },
          },
        },
        {
          key: "notes",
          label: "Notes",
          type: "table",
          columns: [
            { key: "sn", label: "SN", type: "text", numbered: true },
            { key: "note", label: "Note", type: "text" },
          ],
        },
        {
          key: "result",
          label: "Result",
          type: "table",
          readOnly: true,
          fixedRows: [{ step: "Winner" }],
          columns: [{ key: "step", label: "Step", type: "text" }],
        },
      ],
    })
  )
})

let team: Team

// The phase of those two screens, as if the ones before it were approved.
const openConcepts = () =>
  database
    .insert(projectPhases)
    .values({ projectId: team.id, workbook: "02C", openedAt: NOW })

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  defineApp(academyApp)
  await database.pool.end()
})

const rows = z.array(z.record(z.string(), z.json()))

const saveSpec = (values?: JsonObject) =>
  world.save(
    team,
    team.kwaku,
    MASTER_SPEC,
    values ?? {
      specifications: [
        { parameter: "Length" },
        { parameter: "Width" },
        { parameter: "Height" },
      ],
    }
  )

const removeRow = (toolId: string, table: string, index: number) =>
  world.edit(team, team.kwaku, toolId, (payload) => ({
    ...payload,
    [table]: rows.parse(payload[table]).filter((_, at) => at !== index),
  }))

async function comment(
  actor: string,
  toolId: string,
  row: { field: string; key: string } | undefined,
  body = "Look at this",
  parentId?: string
) {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  return addComment({
    ctx: ctx(actor),
    input: { recordId, body, parentId, row },
  })
}

const onSpec = (key: string) => ({ field: "specifications", key })

async function threads(toolId: string, actor = team.kwaku) {
  const recordId = (await currentRecordId(database, team.id, toolId))!

  return (await listComments({ ctx: ctx(actor), input: { recordId } }))!
}

async function join(name: string, role: Role) {
  const [person] = await database
    .insert(people)
    .values({ name, email: `${crypto.randomUUID()}@example.com` })
    .returning({ id: people.id })

  await database
    .insert(personProjectRoles)
    .values({ projectId: team.id, personId: person!.id, role })

  return person!.id
}

const titles = async (personId: string) =>
  (await world.bellOf(personId)).map(({ title }) => title)

describe("a comment on one row", () => {
  it("is known by the row's ID, shows its name and table, and its replies go with it", async () => {
    await saveSpec()

    const { id } = await comment(
      team.lecturer,
      MASTER_SPEC,
      onSpec("DS-002"),
      "Too wide?"
    )

    // Whatever row the browser sends with a reply.
    await comment(team.esi, MASTER_SPEC, onSpec("DS-001"), "It folds.", id)

    expect(await threads(MASTER_SPEC)).toMatchObject([
      {
        body: "Too wide?",
        row: {
          field: "specifications",
          table: "Master design specification",
          key: "DS-002",
          name: "DS-002",
          isThere: true,
        },
        replies: [{ body: "It folds." }],
      },
    ])
    expect(
      await database
        .select({ field: recordComments.fieldKey, row: recordComments.rowKey })
        .from(recordComments)
    ).toEqual([
      { field: "specifications", row: "DS-002" },
      { field: "specifications", row: "DS-002" },
    ])
  })

  it("stays the row's when another is removed, and says so once its own is", async () => {
    await saveSpec()
    await comment(team.kwaku, MASTER_SPEC, onSpec("DS-001"), "First")
    await comment(team.kwaku, MASTER_SPEC, onSpec("DS-002"), "Second")

    await removeRow(MASTER_SPEC, "specifications", 0)

    const seen = async () =>
      (await threads(MASTER_SPEC)).map(({ body, row }) => [
        body,
        row?.name,
        row?.isThere,
      ])

    expect(await seen()).toEqual([
      ["First", "DS-001", false],
      ["Second", "DS-002", true],
    ])

    // A new row has none: it never gets the old ID.
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) => ({
      ...payload,
      specifications: [
        ...rows.parse(payload.specifications),
        { parameter: "Mass" },
      ],
    }))
    expect((await seen())[0]).toEqual(["First", "DS-001", false])

    const [first] = await threads(MASTER_SPEC)

    // It can still be answered and resolved.
    await world.quiet()
    await comment(team.esi, MASTER_SPEC, undefined, "Gone now", first!.id)
    expect(await titles(team.kwaku)).toEqual(["New reply on P1.6, DS-001"])
    await resolveComment({
      ctx: ctx(team.esi),
      input: { commentId: first!.id },
    })
    expect((await threads(MASTER_SPEC))[0]).toMatchObject({
      resolvedByName: "Esi Mansah",
      row: { isThere: false },
    })
  })

  it("belongs to the row again when the row comes back", async () => {
    const saved = await saveSpec()

    await comment(team.kwaku, MASTER_SPEC, onSpec("DS-003"))
    await removeRow(MASTER_SPEC, "specifications", 2)
    expect((await threads(MASTER_SPEC))[0]!.row?.isThere).toBe(false)
    // As when the approved version is put back.
    await database.pool.query(
      "UPDATE tool_records SET payload = $1 WHERE id = $2",
      [JSON.stringify(saved.payload), saved.id]
    )
    expect((await threads(MASTER_SPEC))[0]!.row?.isThere).toBe(true)
  })

  it("can be on a fixed row nobody answered", async () => {
    await world.save(team, team.kwaku, LIFE_PHASE_ANALYSIS, {})
    await comment(team.lecturer, LIFE_PHASE_ANALYSIS, {
      field: "operators",
      key: "9. Storage / Idle",
    })
    expect((await threads(LIFE_PHASE_ANALYSIS))[0]!.row).toEqual({
      field: "operators",
      table: "Operator interaction matrix",
      key: "9. Storage / Idle",
      name: "9. Storage / Idle",
      isThere: true,
    })
  })

  it("is refused for a row or a table the screen does not have, or one that takes none", async () => {
    await saveSpec()
    await openConcepts()
    await world.save(team, team.kwaku, SYNTHESIS, { notes: [{ note: "a" }] })

    for (const [toolId, field, key] of [
      [MASTER_SPEC, "specifications", "DS-009"],
      [MASTER_SPEC, "specifications", ""],
      // Of another table of the screen.
      [MASTER_SPEC, "conflicts", "DS-001"],
      [MASTER_SPEC, "nothing", "DS-001"],
      [MASTER_SPEC, "specificationCount", "DS-001"],
      // Its rows are known only by their place.
      [SYNTHESIS, "notes", "1"],
      [SYNTHESIS, "notes", "a"],
      // The app fills it in whole.
      [SYNTHESIS, "result", "Winner"],
    ] as const) {
      expect(await refused(comment(team.kwaku, toolId, { field, key }))).toBe(
        GONE
      )
    }

    await removeRow(MASTER_SPEC, "specifications", 0)
    expect(
      await refused(comment(team.kwaku, MASTER_SPEC, onSpec("DS-001")))
    ).toBe(GONE)
    expect(await threads(MASTER_SPEC)).toEqual([])
  })

  it("is refused when there is nothing but spaces", async () => {
    await saveSpec()
    expect(
      await refused(comment(team.kwaku, MASTER_SPEC, onSpec("DS-001"), "  \n "))
    ).toBe("Write a comment first")
  })
})

describe("the rows of a grid", () => {
  beforeEach(openConcepts)

  const rowNames = async () => {
    const [record] = (await world.records(team)).filter(
      ({ toolId }) => toolId === SYNTHESIS
    )

    return (await commentRowsOf(database, record!)).map(
      ({ field, name }) => `${field}: ${name}`
    )
  }

  it("take a comment on a criterion without scores and on a path row without a pick", async () => {
    await world.save(team, team.kwaku, MATRIX, {
      functions: [{ name: "Peel" }, { name: "Grate" }],
    })
    await world.save(team, team.kwaku, SYNTHESIS, {
      believe: { groups: [] },
    })

    expect(await rowNames()).toEqual([
      "path: MR-01",
      "path: MR-02",
      "believe: Safe",
      "believe: Easy to clean",
      `believe: ${LONG}`,
    ])

    await comment(team.kwaku, SYNTHESIS, { field: "believe", key: "Safe" })

    const onPath = { field: "path", key: "MR-02" }

    await comment(team.kwaku, SYNTHESIS, onPath)
    await removeRow(MATRIX, "functions", 1)

    // Though Concept Synthesis was not saved again.
    expect((await threads(SYNTHESIS)).map(({ row }) => row)).toMatchObject([
      { name: "Safe", isThere: true },
      { name: "MR-02", isThere: false },
    ])
    expect(await refused(comment(team.kwaku, SYNTHESIS, onPath))).toBe(GONE)
  })

  it("are never those of old answers", async () => {
    await world.save(team, team.kwaku, MATRIX, { functions: [{ name: "a" }] })

    const saved = await world.save(team, team.kwaku, SYNTHESIS, {
      believe: { groups: [] },
    })

    await database.pool.query(
      `UPDATE tool_records SET payload = $1 WHERE id = $2`,
      [JSON.stringify({ path: [{ id: "MR-07", pick: "Drum" }] }), saved.id]
    )
    expect(await rowNames()).not.toContain("path: MR-07")
  })
})

describe("who may comment on a row", () => {
  it("is the mentor too, who still writes nothing else", async () => {
    await saveSpec()

    const mentor = await join("Ing. Kojo Antwi", "Mentor")
    const row = onSpec("DS-001")
    const { id } = await comment(mentor, MASTER_SPEC, row, "@Esi Mansah why?")

    await comment(mentor, MASTER_SPEC, undefined, "And this", id)
    await resolveComment({ ctx: ctx(mentor), input: { commentId: id } })
    expect(await threads(MASTER_SPEC, mentor)).toMatchObject([
      {
        authorName: "Ing. Kojo Antwi",
        authorRole: "Mentor",
        resolvedByName: "Ing. Kojo Antwi",
      },
    ])
    expect(
      await refused(
        world.save(team, mentor, MASTER_SPEC, { specifications: [] })
      )
    ).not.toBe("it was not refused")
  })

  it("is not an observer, nor a supervisor who is not confirmed", async () => {
    await saveSpec()

    const observer = await join("Kofi Asante", "Observer")

    expect(
      await refused(comment(observer, MASTER_SPEC, onSpec("DS-001")))
    ).toBe("You can only read comments on this project.")

    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    expect(
      await refused(comment(team.lecturer, MASTER_SPEC, onSpec("DS-001")))
    ).toBe("You are not confirmed as the supervisor yet.")
  })

  it("is nobody once the project is closed or while the phase has not opened", async () => {
    await saveSpec()

    const mentor = await join("Ing. Kojo Antwi", "Mentor")

    await database.pool.query("DELETE FROM project_phases")

    for (const actor of [team.kwaku, team.lecturer, mentor]) {
      expect(await refused(comment(actor, MASTER_SPEC, onSpec("DS-001")))).toBe(
        "This phase is not open."
      )
    }

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The course ended." },
    })

    for (const actor of [team.kwaku, mentor]) {
      expect(await refused(comment(actor, MASTER_SPEC, onSpec("DS-001")))).toBe(
        "This project is closed."
      )
    }
  })
})

describe("who can be mentioned", () => {
  const names = async () =>
    (
      await mentionable(database, { projectId: team.id, toolId: MASTER_SPEC })
    ).map(({ name, roles }) => [name, roles])

  it("is whoever may comment, with all their roles", async () => {
    await join("Ing. Kojo Antwi", "Mentor")
    await join("Kofi Asante", "Observer")
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.kwaku, role: "DE" })

    const students = [
      ["Abena Darkoa", ["AN"]],
      ["Esi Mansah", ["DE"]],
      ["Ing. Kojo Antwi", ["Mentor"]],
      ["Kwaku Boateng", ["PL", "DE"]],
    ]

    expect(await names()).toEqual([
      students[0],
      ["Dr. K. Mensah-Bonsu", ["SUP"]],
      ...students.slice(1),
    ])

    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    expect(await names()).toEqual(students)
  })

  it.each([
    ["@Esi Mansah can you check this?", ["Esi Mansah"]],
    ["@Esi Mansah, and again @Esi Mansah", ["Esi Mansah"]],
    // An observer cannot answer.
    ["@Kofi Asante", []],
    // The writer.
    ["@Abena Darkoa", []],
    // Not on the project.
    ["@Yaw Frimpong", []],
  ])("in %s", async (body, mentioned) => {
    await saveSpec()
    await join("Kofi Asante", "Observer")
    await comment(team.abena, MASTER_SPEC, onSpec("DS-001"), body)
    expect((await threads(MASTER_SPEC))[0]!.mentions).toEqual(mentioned)
  })

  it("is both of two people of one name", async () => {
    await saveSpec()

    const other = await join("Esi Mansah", "CA")

    await world.quiet()
    await comment(team.abena, MASTER_SPEC, onSpec("DS-001"), "@Esi Mansah")

    const [told] = await titles(team.esi)

    expect(told).toBe("Abena Darkoa mentioned you on P1.6, DS-001")
    expect(await titles(other)).toEqual([told])
  })

  it("stays as it stood after somebody changes their name and leaves", async () => {
    await saveSpec()
    await comment(team.abena, MASTER_SPEC, undefined, "@Esi Mansah look")
    await database
      .update(people)
      .set({ name: "Esi Boateng" })
      .where(eq(people.id, team.esi))
    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.personId, team.esi))
    expect((await threads(MASTER_SPEC))[0]!.mentions).toEqual(["Esi Mansah"])
  })
})

describe("who is told", () => {
  let mentor: string
  let observer: string

  beforeEach(async () => {
    await saveSpec()
    mentor = await join("Ing. Kojo Antwi", "Mentor")
    observer = await join("Kofi Asante", "Observer")
    await world.quiet()
  })

  const bells = async () => ({
    kwaku: await titles(team.kwaku),
    esi: await titles(team.esi),
    abena: await titles(team.abena),
    lecturer: await titles(team.lecturer),
    mentor: await titles(mentor),
    observer: await titles(observer),
  })

  it("is each person once: whoever is mentioned so, and the others of the comment", async () => {
    const { id } = await comment(
      team.lecturer,
      MASTER_SPEC,
      onSpec("DS-001"),
      "@Abena Darkoa will it fit through the door?"
    )

    const other = ["New comment on P1.6, DS-001"]

    expect(await bells()).toEqual({
      kwaku: other,
      esi: other,
      abena: ["Dr. K. Mensah-Bonsu mentioned you on P1.6, DS-001"],
      lecturer: [],
      mentor: [],
      observer: [],
    })
    expect(await world.bellOf(team.abena)).toEqual([
      {
        kind: "mentioned",
        title: "Dr. K. Mensah-Bonsu mentioned you on P1.6, DS-001",
        text: "Master Design Spec on Peeler: @Abena Darkoa will it fit through the door?",
        path: `/projects/${team.id}/tools/${MASTER_SPEC}#comment-${id}`,
      },
    ])
    expect(world.transport().sent.map(({ subject }) => subject)).toEqual([])
  })

  it("is, of a reply, whoever is answered or mentioned, in it once", async () => {
    const { id } = await comment(mentor, MASTER_SPEC, onSpec("DS-001"))

    await world.quiet()
    await comment(team.esi, MASTER_SPEC, undefined, "@Kwaku Boateng?", id)

    const none = { esi: [], abena: [], lecturer: [], observer: [] }

    expect(await bells()).toEqual({
      ...none,
      kwaku: ["Esi Mansah mentioned you on P1.6, DS-001"],
      mentor: ["New reply on P1.6, DS-001"],
    })

    await world.quiet()
    await comment(team.esi, MASTER_SPEC, undefined, "@Ing. Kojo Antwi", id)
    expect(await bells()).toEqual({
      ...none,
      kwaku: [],
      mentor: ["Esi Mansah mentioned you on P1.6, DS-001"],
    })

    // Nobody is told of an answer to their own.
    await world.quiet()
    await comment(mentor, MASTER_SPEC, undefined, "Fine", id)
    expect(await bells()).toEqual({ ...none, kwaku: [], mentor: [] })
  })

  it("reads no row for the whole screen, and a long one cut", async () => {
    await comment(team.kwaku, MASTER_SPEC, undefined, "@Esi Mansah")
    expect(await titles(team.abena)).toEqual(["New comment on P1.6"])
    expect(await titles(team.esi)).toEqual([
      "Kwaku Boateng mentioned you on P1.6",
    ])

    await openConcepts()
    await world.save(team, team.kwaku, SYNTHESIS, { believe: { groups: [] } })
    await world.quiet()
    await comment(team.kwaku, SYNTHESIS, { field: "believe", key: LONG })
    expect(await titles(team.esi)).toEqual([
      "New comment on T2, Cheap to build in the workshop of the co…",
    ])
  })
})

describe("a comment and the work", () => {
  it("writes its table, its row and who was mentioned in the audit log", async () => {
    await saveSpec()

    const { id } = await comment(
      team.lecturer,
      MASTER_SPEC,
      onSpec("DS-001"),
      "@Esi Mansah"
    )

    await comment(team.lecturer, MASTER_SPEC, undefined, "All of it")

    const lines = (await world.auditLines(team.id)).filter(
      ({ action }) => action === "commented"
    )

    expect(lines.map(({ newValue }) => newValue)).toEqual([
      {
        id,
        parentId: null,
        body: "@Esi Mansah",
        table: "specifications",
        row: "DS-001",
        mentioned: [team.esi],
      },
      expect.objectContaining({ table: null, row: null, mentioned: [] }),
    ])
  })

  it("never changes a phase in review or approved, its signatures or its screens", async () => {
    await world.submitted(team)

    const now = async () => ({
      phase: await world.phaseState(team),
      signatures: await world.signatures(team),
      submissions: await world.submissions(team),
      records: await world.records(team),
    })

    const inReview = await now()

    const { id } = await comment(
      team.lecturer,
      MASTER_SPEC,
      onSpec("DS-014"),
      "Wrong"
    )

    await comment(team.esi, MASTER_SPEC, undefined, "Why?", id)
    expect(await now()).toEqual(inReview)

    await world.approve(team, team.lecturer)

    const approved = await now()

    expect(approved.phase).toBe("approved")
    await comment(team.kwaku, LIFE_PHASE_REQS, {
      field: "requirements",
      key: "LP-001",
    })
    await resolveComment({ ctx: ctx(team.kwaku), input: { commentId: id } })
    expect(await now()).toEqual(approved)
  })

  it("stops no submission", async () => {
    await world.complete(team)
    await comment(team.lecturer, MASTER_SPEC, onSpec("DS-014"), "Wrong")
    await world.signAll(team)
    await comment(team.lecturer, MASTER_SPEC, onSpec("DS-013"), "Wrong too")
    await world.submit(team, team.kwaku)
    expect(await world.phaseState(team)).toBe("in_review")
  })

  it("shows one from before comments had rows", async () => {
    const { id: recordId } = await saveSpec()

    await database.pool.query(
      `INSERT INTO record_comments (record_id, project_id, author_id, author_role, body)
       VALUES ($1, $2, $3, 'PL', 'Ask @Esi Mansah')`,
      [recordId, team.id, team.kwaku]
    )

    const [thread] = await threads(MASTER_SPEC)

    expect(thread).toMatchObject({ body: "Ask @Esi Mansah", mentions: [] })
    expect(thread!.row).toBeUndefined()
  })
})
