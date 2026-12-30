import {
  addComment,
  listComments,
  resolveComment,
} from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { getDocumentControl } from "@imhogen/engine/document-control"
import { recordRoutes } from "@imhogen/engine/files/record-routes"
import { createRecord } from "@imhogen/engine/records/create-record"
import { refusal } from "@imhogen/engine/records/record-result"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { and, asc, eq } from "drizzle-orm"
import { NextRequest } from "next/server"
import { createRouteHandler } from "uploadthing/next"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { z } from "zod"

import type { PhaseState } from "@/db/project-lists"
import {
  auditLog,
  personProjectRoles,
  projectPhases,
  serviceTracks,
  supervisorRequests,
  toolRecords,
  type Role,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phaseTreeOf } from "@/lib/phase-tree"
import { chaptersOf } from "@/lib/thesis"
import type { ProjectForm } from "@/lib/project-fields"
import { toolPath } from "@/lib/project-paths"
import { uploadRefusal } from "@/server/files/upload-router"
import { changeForm } from "@/server/projects/change-form"
import { closeProject } from "@/server/projects/close-project"
import { createWorld, FORM, NOW, type People } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"

import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  FUNCTION_STRUCTURE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  MORPH_MATRIX,
  ORGANS,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"

import { openPhase } from "./change-phases"
import { isReachable, phaseOfTool, phasesOf } from "./read-phases"
import { saveScreen } from "./save-screen"

const world = createWorld()

const { database, ctx } = world

const CLOSED_PHASE = "This phase is not open."

const CLOSED_PROJECT = "This project is closed."

const NO_FILES = "You cannot attach files to this tool"

const NO_STORAGE = "Files cannot be uploaded right now."

let who: People

let id: string

beforeEach(async () => {
  who = await world.setUp()
  id = await world.start(who.kwaku, who.workspace)
  // None in tests, whatever the computer has.
  vi.stubEnv("UPLOADTHING_TOKEN", "")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await database.pool.end()
})

const makeReady = () => world.makeReady(id, who.kwaku, who.lecturer)

const save = (
  actor: string,
  toolId: string = DESIGN_BRIEF,
  values: JsonObject = { problemStatement: "Peeling by hand" },
  expectedUpdatedAt?: Date
) =>
  saveScreen({
    ctx: ctx(actor),
    input: { projectId: id, toolId, values, expectedUpdatedAt },
  })

// The engine's own way to start a record, past Academy's.
const start = (actor: string, toolId: string = DESIGN_BRIEF) =>
  createRecord({ ctx: ctx(actor), input: { projectId: id, toolId } })

// What the upload route answers this person, as the browser asks it.
async function upload(
  actor: string | null,
  route: "recordFiles" | "largeFiles" | "drawingFiles" = "recordFiles",
  toolId: string = DESIGN_BRIEF
) {
  const type = route === "drawingFiles" ? "image/png" : "image/jpeg"

  const { POST } = createRouteHandler({
    router: recordRoutes({
      session: async () => (actor ? { user: { id: actor } } : null),
      database: () => database,
      refusal: uploadRefusal,
    }),
    config: { logLevel: "None" },
  })

  const response = await POST(
    new NextRequest(
      `http://localhost/api/uploadthing?actionType=upload&slug=${route}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-uploadthing-package": "@uploadthing/react",
          "x-uploadthing-version": "7.7.4",
        },
        body: JSON.stringify({
          files: [{ name: "photo", size: 2048, type, lastModified: 0 }],
          input: { projectId: id, toolId },
        }),
      }
    )
  )

  return z.object({ message: z.string() }).parse(await response.json()).message
}

async function putIn(state: PhaseState, workbook: Workbook = "02A") {
  await database
    .update(projectPhases)
    .set({ state, approvedAt: state === "approved" ? NOW : null })
    .where(
      and(eq(projectPhases.projectId, id), eq(projectPhases.workbook, workbook))
    )
}

async function addReader(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role.toLowerCase()}@x.example`
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: id, role })

  return personId
}

const phases = async () =>
  (await phasesOf(database, id)).map(({ workbook, state }) => [workbook, state])

const recordsOf = () =>
  database.select().from(toolRecords).where(eq(toolRecords.projectId, id))

const phaseLines = async () =>
  (
    await database
      .select({
        field: auditLog.field,
        oldValue: auditLog.oldValue,
        newValue: auditLog.newValue,
        reason: auditLog.reason,
        actorId: auditLog.actorId,
      })
      .from(auditLog)
      .where(eq(auditLog.projectId, id))
      .orderBy(asc(auditLog.createdAt))
  ).filter(({ field }) => field.startsWith("phase."))

async function tree(actor: string) {
  const { newest, workbooks } = await phaseTreeOf(
    ctx(actor),
    await openProject({ ctx: ctx(actor), input: { projectId: id } })
  )

  return { newest, workbooks }
}

async function changeRoute(
  output: ProjectForm["output"],
  newRoute: ServiceTrack
) {
  await changeForm({
    ctx: ctx(who.kwaku),
    input: {
      projectId: id,
      revision: (await world.detailsOf(id)).revision,
      form: { ...FORM, output },
      newRoute,
    },
    now: NOW,
    open: serviceTracks,
  })
}

const close = () =>
  closeProject({
    ctx: ctx(who.kwaku),
    input: { projectId: id, reason: "The team stopped." },
  })

describe("when the first phase opens", () => {
  it.each<[string, Partial<ProjectForm>, Workbook]>([
    ["Product design", {}, "02A"],
    ["New process line", { output: "new_line" }, "03C"],
    ["Improving a process", { output: "existing_process" }, "03A"],
    ["Research", { output: "research", researchFirst: "" }, "04A"],
  ])("a %s project that becomes ready opens it", async (_, form, workbook) => {
    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })
    id = await world.start(who.kwaku, who.workspace, {
      ...form,
      title: "Second",
    })

    expect(await phases()).toEqual([])

    await makeReady()

    expect(await phasesOf(database, id)).toEqual([
      {
        projectId: id,
        workbook,
        state: "open",
        openedAt: NOW,
        approvedAt: null,
        version: 1,
      },
    ])
    expect(await phaseLines()).toEqual([
      {
        field: `phase.${workbook}`,
        oldValue: null,
        newValue: "open",
        reason: null,
        actorId: who.lecturer,
      },
    ])
  })

  it("nothing is open before that, up to the calendar being proposed", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await world.accept(id, who.lecturer)
    await world.propose(id, who.kwaku)

    expect(await phases()).toEqual([])
    await expect(save(who.kwaku)).rejects.toThrow(CLOSED_PHASE)
  })

  it("a changed calendar that is agreed later changes nothing", async () => {
    await makeReady()
    await putIn("in_review")

    const before = await phasesOf(database, id)

    await world.propose(id, who.kwaku)
    await world.agree(id, who.lecturer)

    expect(await phasesOf(database, id)).toEqual(before)
    expect(await phaseLines()).toHaveLength(1)
  })

  it("is undone with the change it is part of", async () => {
    await expect(
      database.transaction(async (transaction) => {
        await openPhase(
          { transaction, actor: who.kwaku, projectId: id },
          { workbook: "02A", now: NOW }
        )
        throw new Error("The calendar was not agreed after all")
      })
    ).rejects.toThrow()

    expect(await phases()).toEqual([])
  })

  it("leaves two phases open at once possible", async () => {
    await makeReady()
    await database.transaction((transaction) =>
      openPhase(
        { transaction, actor: who.kwaku, projectId: id },
        { workbook: "02B", now: NOW }
      )
    )

    expect(await phases()).toEqual([
      ["02A", "open"],
      ["02B", "open"],
    ])
    await expect(
      save(who.kwaku, TRANSFORMATION, { stages: [{ name: "A" }] })
    ).resolves.toBeDefined()
  })
})

describe("the state of a phase", () => {
  beforeEach(makeReady)

  it("with no stored row, its screens are neither read nor filled in", async () => {
    expect(await phaseOfTool(database, id, TRANSFORMATION)).toBeUndefined()

    const { workbooks } = await tree(who.kwaku)

    expect(workbooks.find((each) => each.id === "02B")?.tools).toEqual([
      expect.objectContaining({ toolId: TRANSFORMATION, open: false }),
      expect.objectContaining({ toolId: FUNCTION_STRUCTURE, open: false }),
      expect.objectContaining({ toolId: MORPH_MATRIX, open: false }),
      expect.objectContaining({ toolId: CONCEPT_SYNTHESIS, open: false }),
      expect.objectContaining({ toolId: BELIEVE_AND_PUGH, open: false }),
      expect.objectContaining({ toolId: ORGANS, open: false }),
    ])
    await expect(
      save(who.kwaku, TRANSFORMATION, { stages: [{ name: "A" }] })
    ).rejects.toThrow(CLOSED_PHASE)
    await expect(start(who.kwaku, TRANSFORMATION)).rejects.toThrow()
    expect(await upload(who.kwaku, "recordFiles", TRANSFORMATION)).toBe(
      CLOSED_PHASE
    )
    expect(await recordsOf()).toEqual([])
  })

  it("open, students read, start, type, draw and upload", async () => {
    const started = await save(who.kwaku)

    expect(started).toMatchObject({
      toolId: DESIGN_BRIEF,
      state: "draft",
      cycle: 1,
    })
    await expect(
      save(
        who.kwaku,
        DESIGN_BRIEF,
        { problemStatement: "More" },
        started.updatedAt
      )
    ).resolves.toMatchObject({ payload: { problemStatement: "More" } })
    await expect(start(who.kwaku, MASTER_SPEC)).resolves.toBeDefined()

    // Past every check of who, where and when: only the storage is missing.
    for (const route of [
      "recordFiles",
      "largeFiles",
      "drawingFiles",
    ] as const) {
      expect(await upload(who.kwaku, route)).toBe(NO_STORAGE)
    }

    vi.stubEnv("UPLOADTHING_TOKEN", "set")
    expect(
      await uploadRefusal(database, who.kwaku, {
        projectId: id,
        toolId: DESIGN_BRIEF,
      })
    ).toBeUndefined()

    const screen = await getRecordScreen(database, who.kwaku, id, DESIGN_BRIEF)

    expect(screen.can.write).toBe(true)
  })

  it("any student fills in any screen, whatever their role", async () => {
    await world.join(id, who.kwaku, who.esi, ["TE"])

    await expect(save(who.esi)).resolves.toBeDefined()
    await expect(save(who.esi, MASTER_SPEC, {})).resolves.toBeDefined()
  })

  it.each(["in_review", "approved"] as const)(
    "%s, everyone on the project reads, and nobody types, draws or uploads",
    async (state) => {
      const observer = await addReader("Observer")
      const record = await save(who.kwaku)

      await putIn(state)

      for (const reader of [who.kwaku, who.lecturer, observer]) {
        // In the menu, also the screen nobody started.
        const { workbooks } = await tree(reader)

        expect(workbooks[0]!.tools).toEqual([
          expect.objectContaining({
            toolId: DESIGN_BRIEF,
            open: true,
            state: "draft",
          }),
          ...[
            LIFE_PHASE_ANALYSIS,
            LIFE_PHASE_REQS,
            SYSTEM_REQS,
            ENV_REG_REQS,
            MASTER_SPEC,
            PLAN_AND_STRATEGY,
            CYCLE_PLAN,
          ].map((toolId) =>
            expect.objectContaining({
              toolId,
              open: true,
              state: "notStarted",
            })
          ),
        ])
        // At its address.
        expect(await phaseOfTool(database, id, DESIGN_BRIEF)).toBeDefined()

        const screen = await getRecordScreen(database, reader, id, DESIGN_BRIEF)

        expect(screen.record?.payload).toEqual(record.payload)
        expect(screen.can).toMatchObject({ write: false, sign: [] })
        expect(
          (await getRecordScreen(database, reader, id, MASTER_SPEC)).can.write
        ).toBe(false)
        expect(await isReachable(database, record.id)).toBe(true)
      }

      await expect(
        save(
          who.kwaku,
          DESIGN_BRIEF,
          { problemStatement: "Late" },
          record.updatedAt
        )
      ).rejects.toThrow(CLOSED_PHASE)
      await expect(save(who.kwaku, MASTER_SPEC, {})).rejects.toThrow(
        CLOSED_PHASE
      )
      await expect(start(who.kwaku, MASTER_SPEC)).rejects.toThrow()
      expect(await upload(who.kwaku)).toBe(CLOSED_PHASE)
      expect(await upload(who.kwaku, "drawingFiles")).toBe(CLOSED_PHASE)
      expect(await recordsOf()).toMatchObject([
        { id: record.id, payload: record.payload },
      ])

      await expect(
        addComment({
          ctx: ctx(who.kwaku),
          input: { recordId: record.id, body: "Is this enough?" },
        })
      ).resolves.toBeDefined()
    }
  )
})

describe("saving", () => {
  beforeEach(makeReady)

  it("keeps a draft that is not complete", async () => {
    expect((await save(who.kwaku, PLAN_AND_STRATEGY, {})).payload).toEqual({})
  })

  it("is refused when someone else saved in between, and theirs stays", async () => {
    await world.join(id, who.kwaku, who.esi)

    const { updatedAt } = await save(who.kwaku)

    await save(who.esi, DESIGN_BRIEF, { problemStatement: "Esi's" }, updatedAt)

    const late = await save(
      who.kwaku,
      DESIGN_BRIEF,
      { problemStatement: "Kwaku's" },
      updatedAt
    ).catch((error: Error) => refusal(error))

    expect(late).toEqual({ status: "stale" })
    expect(await recordsOf()).toMatchObject([
      { payload: { problemStatement: "Esi's" } },
    ])
  })

  it("lets one of two first saves at the same moment through", async () => {
    await world.join(id, who.kwaku, who.esi)

    const results = await Promise.all(
      [who.kwaku, who.esi].map((actor) =>
        save(actor).then(
          () => "saved",
          (error: Error) => refusal(error)?.status
        )
      )
    )

    expect(results.toSorted()).toEqual(["saved", "stale"])
    expect(await recordsOf()).toHaveLength(1)
  })

  // Submits the phase, and saves while that is under way.
  async function saveDuringSubmit(run: () => Promise<{ id: string }>) {
    const { promise: isLocked, resolve: locked } = Promise.withResolvers<void>()
    const { promise: mayEnd, resolve: end } = Promise.withResolvers<void>()

    const submitting = database.transaction(async (transaction) => {
      await transaction
        .update(projectPhases)
        .set({ state: "in_review" })
        .where(eq(projectPhases.projectId, id))
      locked()
      await mayEnd
    })

    await isLocked

    const saving = run().then(
      () => "saved",
      () => "refused"
    )

    const first = await Promise.race([
      saving,
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 300)),
    ])

    end()
    await submitting

    return [first, await saving]
  }

  it("waits for a phase that is being submitted, and is then refused", async () => {
    expect(await saveDuringSubmit(() => save(who.kwaku))).toEqual([
      "waiting",
      "refused",
    ])
    // The engine's check in the transaction that starts a record, on its own.
    await putIn("open")
    expect(await saveDuringSubmit(() => start(who.kwaku))).toEqual([
      "waiting",
      "refused",
    ])
    expect(await recordsOf()).toEqual([])
  })

  it("waits too when the record was started before", async () => {
    const { updatedAt } = await save(who.kwaku)

    expect(
      await saveDuringSubmit(() =>
        save(who.kwaku, DESIGN_BRIEF, { problemStatement: "Late" }, updatedAt)
      )
    ).toEqual(["waiting", "refused"])
  })
})

describe("who may not fill in a screen", () => {
  beforeEach(makeReady)

  it("is an observer, a mentor, the supervisor, IMHOGEN's staff and a stranger", async () => {
    const { updatedAt } = await save(who.kwaku)

    const others = [
      await addReader("Observer"),
      await addReader("Mentor"),
      who.lecturer,
      who.ama,
      who.yaw,
    ]

    for (const actor of others) {
      await expect(
        save(actor, DESIGN_BRIEF, { problemStatement: "Theirs" }, updatedAt)
      ).rejects.toThrow("may not write P1.1")
      await expect(save(actor, MASTER_SPEC, {})).rejects.toThrow(
        "may not write P1.6"
      )
      await expect(start(actor, MASTER_SPEC)).rejects.toThrow(
        "may not write P1.6"
      )
      expect(await upload(actor)).toBe(NO_FILES)
    }

    expect(await upload(null)).toBe(NO_FILES)
    expect(await recordsOf()).toMatchObject([
      { toolId: DESIGN_BRIEF, updatedAt },
    ])
  })

  it("is everyone once the project is closed, who may still read", async () => {
    const { id: recordId, updatedAt } = await save(who.kwaku)

    await close()

    await expect(
      save(who.kwaku, DESIGN_BRIEF, { problemStatement: "Late" }, updatedAt)
    ).rejects.toThrow(CLOSED_PROJECT)
    await expect(save(who.kwaku, MASTER_SPEC, {})).rejects.toThrow(
      CLOSED_PROJECT
    )
    await expect(start(who.kwaku, MASTER_SPEC)).rejects.toThrow()
    expect(await upload(who.kwaku)).toBe(CLOSED_PROJECT)
    await expect(
      addComment({ ctx: ctx(who.kwaku), input: { recordId, body: "Late" } })
    ).rejects.toThrow(CLOSED_PROJECT)
    expect(
      (await getRecordScreen(database, who.kwaku, id, DESIGN_BRIEF)).can.write
    ).toBe(false)
  })
})

describe("a change of route", () => {
  beforeEach(makeReady)

  it("takes the open phase away, and going back brings the drafts with it", async () => {
    const draft = await save(who.kwaku)

    await changeRoute("new_line", "AC-PR-B")

    expect(await phases()).toEqual([])
    expect((await phaseLines()).at(-1)).toEqual({
      field: "phase.02A",
      oldValue: "open",
      newValue: null,
      reason: "The route changed.",
      actorId: who.kwaku,
    })
    await expect(
      save(
        who.kwaku,
        DESIGN_BRIEF,
        { problemStatement: "Late" },
        draft.updatedAt
      )
    ).rejects.toThrow(CLOSED_PHASE)
    expect(await isReachable(database, draft.id)).toBe(false)
    await expect(
      addComment({
        ctx: ctx(who.kwaku),
        input: { recordId: draft.id, body: "Hidden" },
      })
    ).rejects.toThrow(CLOSED_PHASE)
    expect(await recordsOf()).toHaveLength(1)

    await changeRoute("machine", "AC-PD")

    // On the route again, but not ready: the draft is there and not said.
    expect((await tree(who.kwaku)).workbooks[0]!.tools[0]).toMatchObject({
      open: false,
      state: "notStarted",
    })

    await world.propose(id, who.kwaku)
    await world.agree(id, who.lecturer)

    expect(await phases()).toEqual([["02A", "open"]])
    expect(await isReachable(database, draft.id)).toBe(true)

    const screen = await getRecordScreen(database, who.kwaku, id, DESIGN_BRIEF)

    expect(screen.record?.payload).toEqual(draft.payload)
    await expect(
      save(
        who.kwaku,
        DESIGN_BRIEF,
        { problemStatement: "Again" },
        draft.updatedAt
      )
    ).resolves.toBeDefined()
  })
})

describe("the menu", () => {
  it("lists every phase of the route in order, the newest named", async () => {
    await makeReady()

    const { newest, workbooks } = await tree(who.kwaku)

    expect(newest).toBe("02A")
    expect(
      workbooks.map(({ label, tools }) => [
        label,
        tools.map((tool) => [tool.name, tool.open]),
      ])
    ).toEqual([
      [
        "Brief and specifications",
        [
          ["Design Brief", true],
          ["Life Phase Analysis", true],
          ["Life Phase Reqs", true],
          ["System Reqs", true],
          ["Env & Reg Reqs", true],
          ["Master Design Spec", true],
          ["Plan & Strategy", true],
          ["Cycle Execution Plan", true],
        ],
      ],
      [
        "Concepts",
        [
          ["TrfP & Operators", false],
          ["Function Structure", false],
          ["Morph Matrix", false],
          ["Concept Synthesis", false],
          ["Believe & Pugh", false],
          ["Organ & Topology", false],
        ],
      ],
      [
        "Layout and calculations",
        [
          ["Constr Reqs & Loads", false],
          ["Math & Constr Groups", false],
          ["Prelim Layout", false],
          ["Definitive Spec", false],
          ["CAD Clash & DFMA", false],
        ],
      ],
      [
        "Simulation",
        [
          ["V&V Charter & BCs", false],
          ["Mesh & Parity", false],
          ["FEA Results & Opt", false],
        ],
      ],
      [
        "Parts list and drawings",
        [
          ["Master BOM", false],
          ["Assy Tree (L0-L4)", false],
          ["EDDMS 7-Gate & QA", false],
        ],
      ],
      [
        "Prototype and tests",
        [
          ["Proto Plan & Kit", false],
          ["Build & Safety", false],
          ["Test vs Spec & ECO", false],
        ],
      ],
      [
        "Thesis and closing",
        [
          ["Parity & TDP Index", false],
          ["Portfolio & Vault Lock", false],
          ...chaptersOf("02G").map(({ name }) => [name, false]),
          ["Defence slides", false],
        ],
      ],
    ])
  })
})

describe("the document control", () => {
  it("names the supervisor as who checks, with their role and no department", async () => {
    await makeReady()

    const { id: recordId } = await save(who.kwaku)

    expect(
      await getDocumentControl(database, who.kwaku, recordId)
    ).toMatchObject({
      preparedBy: { name: "Kwaku Boateng", role: "PL", department: null },
      checkedBy: { name: "Dr. K. Mensah-Bonsu", role: "SUP" },
      checkedAt: null,
    })
  })
})

describe("comments", () => {
  let recordId: string

  beforeEach(async () => {
    await makeReady()
    await world.join(id, who.kwaku, who.esi)
    recordId = (await save(who.kwaku)).id
    await world.quiet()
  })

  const comment = (actor: string, body = "Look at this", parentId?: string) =>
    addComment({ ctx: ctx(actor), input: { recordId, body, parentId } })

  it("tell the students and the supervisor, and a reply whoever is answered, never the writer", async () => {
    const observer = await addReader("Observer")
    const { id: first } = await comment(who.lecturer)
    const path = `${toolPath(id, DESIGN_BRIEF)}#comment-${first}`

    const told = {
      kind: "commented",
      title: "New comment on P1.1",
      text: "Design Brief on Peeler: Look at this",
      path,
    }

    expect(await world.bellOf(who.kwaku)).toEqual([told])
    expect(await world.bellOf(who.esi)).toEqual([told])
    expect(await world.bellOf(who.lecturer)).toEqual([])
    expect(await world.bellOf(observer)).toEqual([])

    await world.quiet()
    await comment(who.esi, "Done", first)

    expect(await world.bellOf(who.lecturer)).toMatchObject([
      { kind: "comment_replied", title: "New reply on P1.1" },
    ])
    expect(await world.bellOf(who.kwaku)).toEqual([])
    expect(await world.bellOf(who.esi)).toEqual([])

    await resolveComment({
      ctx: ctx(who.lecturer),
      input: { commentId: first },
    })
    expect(
      await listComments({ ctx: ctx(observer), input: { recordId } })
    ).toMatchObject([
      { resolvedByName: "Dr. K. Mensah-Bonsu", replies: [{ body: "Done" }] },
    ])
  })

  it("are only read by an observer", async () => {
    const { id: commentId } = await comment(who.kwaku)
    const reader = await addReader("Observer")

    await expect(comment(reader)).rejects.toThrow(
      "You can only read comments on this project."
    )
    await expect(
      resolveComment({ ctx: ctx(reader), input: { commentId } })
    ).rejects.toThrow("You can only read comments on this project.")
    expect(
      await listComments({ ctx: ctx(reader), input: { recordId } })
    ).toHaveLength(1)
  })

  it("are written, answered and resolved by an association's mentor", async () => {
    const mentor = await addReader("Mentor")
    const { id: commentId } = await comment(mentor)

    await comment(mentor, "And this", commentId)
    await resolveComment({ ctx: ctx(mentor), input: { commentId } })
    expect(
      await listComments({ ctx: ctx(mentor), input: { recordId } })
    ).toMatchObject([{ authorRole: "Mentor", replies: [{ body: "And this" }] }])
  })

  it("are only read by a supervisor who is not confirmed", async () => {
    const { id: commentId } = await comment(who.kwaku)

    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, id))

    await expect(comment(who.lecturer)).rejects.toThrow(
      "You are not confirmed as the supervisor yet."
    )
    await expect(
      resolveComment({ ctx: ctx(who.lecturer), input: { commentId } })
    ).rejects.toThrow("You are not confirmed as the supervisor yet.")
    expect(
      await listComments({ ctx: ctx(who.lecturer), input: { recordId } })
    ).toHaveLength(1)
  })

  it("are not for IMHOGEN's staff or a stranger, who read none", async () => {
    for (const actor of [who.ama, who.yaw]) {
      await expect(comment(actor)).rejects.toThrow("may not comment")
      expect(
        await listComments({ ctx: ctx(actor), input: { recordId } })
      ).toBeNull()
    }
  })
})
