import type { JsonObject } from "@imhogen/engine/db/schema"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { Client } from "pg"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { PhaseState } from "@/db/project-lists"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import { files, projectPhases, toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  DESIGN_BRIEF,
  MASTER_SPEC,
  MATH_GROUPS,
} from "@/lib/tool-id"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, withCell, type Team } from "@/server/phases/testing"
import { at, createMarkWorld, withRate } from "@/server/phases/testing-marks"
import { submitThesis } from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"

import { approvedWorkOf } from "./approved-work"
import { readThesis } from "./read-thesis"

// Each test takes a project through several approvals.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

// A screen of the third phase, which has none of its own yet, that holds files.
registerTool(
  defineTool({
    id: "X4",
    name: "CAD files",
    workbook: "02C",
    tier: "both",
    fields: [
      { key: "drawing", label: "Drawing", type: "fileLink" },
      { key: "photo", label: "Photo", type: "fileLink" },
      {
        key: "secret",
        label: "Secret",
        type: "text",
        hidden: true,
        systemFilled: true,
      },
    ],
  })
)

const PUGH = `${BELIEVE_AND_PUGH}:pugh`

const CONCEPTS = `${CONCEPT_SYNTHESIS}:concepts`

const RESULT = `${BELIEVE_AND_PUGH}:result`

const RISKS = `${BELIEVE_AND_PUGH}:risks`

const SPEC = `${MASTER_SPEC}:specifications`

const UNANSWERED = "Data from P2 changed. Say what you checked first."

const world = createMarkWorld()

const { database, ctx } = world

let team: Team

const putPhase = (workbook: Workbook, state: PhaseState) =>
  database
    .insert(projectPhases)
    .values({
      projectId: team.id,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: NOW,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: NOW },
    })

// Both first phases approved through the app, and the last one open.
const thesisOpen = world.once(async () => {
  team = await world.begin()
  await world.secondPhase("approved")

  for (const workbook of ["02C", "02D", "02E", "02F"] as const) {
    await putPhase(workbook, "approved")
  }

  await putPhase("02G", "open")

  return team
})

beforeEach(async () => {
  team = await thesisOpen()
})

afterAll(async () => {
  await database.pool.end()
})

const work = () =>
  approvedWorkOf(database, { id: team.id, serviceTrack: "AC-PD" })

const phaseOf = async (workbook: Workbook) =>
  (await work()).find(({ phase }) => phase.workbook === workbook)!

const chapter = (id: string, approved: string, more: JsonObject = {}) =>
  world.save(`02G-${id}`, {
    sections: [{ heading: "Results", text: "It works.", approved }],
    ...more,
  })

const thesis = () =>
  readThesis({ ctx: ctx(team.kwaku), input: { projectId: team.id } })

const chapterOf = async (id: string) =>
  (await thesis()).chapters.find((each) => each.id === id)!

const pickOf = async (id: string, section = 0) =>
  (await chapterOf(id)).sections[section]!.approved[0]!

const screen = async (toolId: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId },
  }))!

// The list of a chapter: its options with the names and links it shows.
async function listOf(id: string) {
  const { tool } = await screen(`02G-${id}`)
  const sections = tool.fields.find(({ key }) => key === "sections")

  const column =
    sections?.type === "table"
      ? sections.columns.find(({ key }) => key === "approved")
      : undefined

  if (column?.type !== "select") {
    throw new Error("No list")
  }

  return column
}

const wrongIn = async (id: string) =>
  (await world.pageOf("02G")).screens.find(
    ({ toolId }) => toolId === `02G-${id}`
  )!.wrong

// A made-up answer in the first row of the Pugh matrix of P2.
const rationale = (text: string) =>
  world.edit(team, team.kwaku, BELIEVE_AND_PUGH, (payload) => {
    // SAFETY: the grid of the sample, as the save took it.
    const grid = payload.pugh as { own: Record<string, JsonObject> }
    const [first] = Object.keys(grid.own)

    return {
      ...payload,
      pugh: {
        ...grid,
        own: {
          ...grid.own,
          [first!]: { ...grid.own[first!], rationale: text },
        },
      },
    }
  })

async function reopenSecond(now = 20) {
  await world.ask(team, team.kwaku, { workbook: "02B", now: at(now) })
  await world.reopen(team, team.lecturer, at(now + 1))
}

async function handSecond(now = 22) {
  await world.signAll(team, "02B")
  await world.submit(team, team.kwaku, at(now), "02B")
}

async function changeSecond(edit: () => ReturnType<typeof rationale>) {
  await reopenSecond()
  await edit()
  await handSecond()
  await world.approve(team, team.lecturer, { workbook: "02B", now: at(23) })
}

const thesisMarks = async () => (await world.pageOf("02G")).marks.open

describe("which work is approved", () => {
  it("is the locked records of an approved phase, by its screens in order", async () => {
    const first = await phaseOf("02A")

    expect(first).toMatchObject({ version: 1, isKept: false, isSkipped: false })
    expect(first.parts.map(({ code }) => code)).toContain(SPEC)
    expect(first.parts.find(({ code }) => code === SPEC)!.name).toBe(
      "P1.6 Master Design Spec: Master design specification"
    )

    const screens = first.parts.map(({ toolId }) => toolId)

    expect(screens).toEqual(screens.toSorted())
    expect(screens[0]).toBe(DESIGN_BRIEF)
  })

  it.each(["open", "in review", "sent back"])(
    "is the kept copy of the version in force while the phase is %s for a change",
    async (state) => {
      await chapter("CH-04", PUGH)

      const before = await pickOf("CH-04")

      await reopenSecond()
      await rationale("A draft nobody approved")

      if (state !== "open") {
        await handSecond()
      }

      if (state === "sent back") {
        await world.sendBack(team, team.lecturer, "Again.", at(24), "02B")
      }

      expect(await phaseOf("02B")).toMatchObject({ version: 1, isKept: true })

      const now = await pickOf("CH-04")

      expect(now).toEqual({ ...before, isKept: true })
      expect(JSON.stringify(await thesis())).not.toContain("A draft nobody")
      expect((await listOf("CH-04")).optionLinks?.[PUGH]).toEqual({
        href: `/projects/${team.id}/tools/${BELIEVE_AND_PUGH}?version=1`,
        note: "version 1",
      })
      expect(await thesisMarks()).toEqual([])
    }
  )

  it("is nothing of a phase that was never approved, or was skipped", async () => {
    await putPhase("02B", "open")
    expect(await phaseOf("02B")).toMatchObject({
      isSkipped: false,
      version: undefined,
      parts: [],
    })

    expect((await chapterOf("CH-04")).work).toMatchObject([
      { phase: { workbook: "02B" }, isSkipped: false, version: undefined },
    ])
  })

  it("is nothing of an approved phase with no screens, which still has its version", async () => {
    expect(await phaseOf("02D")).toMatchObject({
      version: 1,
      parts: [],
      files: [],
    })
    // Its chapter needs no pick.
    await world.save("02G-CH-06", {
      sections: [{ heading: "Results", text: "It works." }],
    })
    expect(await wrongIn("CH-06")).toBe(0)
  })
})

describe("what a chapter offers", () => {
  it("is the parts of its own phases, or of all for one about the whole project", async () => {
    const phasesIn = async (id: string) =>
      new Set((await listOf(id)).options.map((code) => code.split("-")[0]))

    expect(await phasesIn("CH-04")).toEqual(new Set(["02B"]))
    expect(await phasesIn("CH-09")).toEqual(new Set(["02A", "02B"]))
    expect((await listOf("CH-04")).optionNames?.[PUGH]).toBe(
      "P4.3 Believe & Pugh: Weighted Pugh matrix"
    )
  })
})

describe("a pick when its phase changes", () => {
  it("shows version 2 and marks the last phase, which waits for the answer", async () => {
    await chapter("CH-04", PUGH)
    await changeSecond(() => rationale("Two drums cost less to clean"))

    const pick = await pickOf("CH-04")

    expect(pick).toMatchObject({ version: 2, isKept: false })
    expect(JSON.stringify(pick)).toContain("Two drums cost less to clean")

    const [mark, ...others] = await thesisMarks()

    expect(others).toEqual([])
    expect(mark!.usedIn).toEqual([
      { toolId: "02G-CH-04", name: "Concept Synthesis & Selection" },
    ])
    expect(mark!.changes.map(({ field }) => field)).toEqual(["pugh"])
    expect(await refused(world.submit(team, team.kwaku, at(30), "02G"))).toBe(
      UNANSWERED
    )

    // Answered, only what the chapters still miss stops it.
    await world.answerMark(team, team.kwaku)
    expect(
      await refused(world.submit(team, team.kwaku, at(31), "02G"))
    ).not.toBe(UNANSWERED)
  })

  it("shows version 2 and marks nothing when its part is the same", async () => {
    await chapter("CH-04", RISKS)
    await changeSecond(() => rationale("Two drums cost less to clean"))

    expect(await pickOf("CH-04")).toMatchObject({ version: 2 })
    expect(await thesisMarks()).toEqual([])
  })

  it("marks a part the app works out once it reads differently", async () => {
    await chapter("CH-04", RESULT)
    await changeSecond(() =>
      world.edit(team, team.kwaku, CONCEPT_SYNTHESIS, (payload) =>
        withCell(payload, "concepts", 0, { name: "Twin drum" })
      )
    )

    const [mark] = await thesisMarks()

    expect(mark?.changes).toMatchObject([
      {
        screen: { toolId: BELIEVE_AND_PUGH },
        field: "result",
        label: "Result",
        usedIn: ["02G-CH-04"],
      },
    ])
  })

  it("shows version 1 and marks nothing when version 1 is put back", async () => {
    await chapter("CH-04", PUGH)

    const before = await pickOf("CH-04")

    await reopenSecond()
    await rationale("A draft nobody approved")
    await world.putBack(team, team.lecturer, { now: at(24) })

    expect(await pickOf("CH-04")).toEqual(before)
    expect(await thesisMarks()).toEqual([])
  })

  it("reads Removed, marks the phase and is wrong once its part is empty", async () => {
    // The one part of P1 its team may leave empty.
    const diagram = `${DESIGN_BRIEF}:contextDiagram`
    const file = "file:00000000-0000-4000-8000-000000000001"

    const [brief] = await database
      .select({ id: toolRecords.id, payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, DESIGN_BRIEF)
        )
      )

    await database
      .update(toolRecords)
      .set({
        payload: {
          ...brief!.payload,
          contextDiagram: { scene: file, image: file },
        },
      })
      .where(eq(toolRecords.id, brief!.id))

    await chapter("CH-03", diagram)
    expect(await pickOf("CH-03")).toMatchObject({ isRemoved: false })
    expect(await wrongIn("CH-03")).toBe(0)

    await world.changeFirst(async () => {
      await world.edit(team, team.kwaku, DESIGN_BRIEF, (payload) => ({
        ...payload,
        contextDiagram: null,
      }))
    }, 20)

    expect(await pickOf("CH-03")).toEqual({ code: diagram, isRemoved: true })
    expect(await wrongIn("CH-03")).toBe(1)
    expect((await thesisMarks()).map(({ usedIn }) => usedIn)).toMatchObject([
      [{ toolId: "02G-CH-03" }],
    ])
  })
})

describe("a pick that is not approved work", () => {
  it.each([
    ["made up", `${BELIEVE_AND_PUGH}:nothing`],
    ["of a phase its chapter is not about", SPEC],
    ["of the last phase itself", "02G-CH-02:sections"],
  ])("gives no data and is wrong when it is %s", async (_, code) => {
    await chapter("CH-04", code)

    expect(await pickOf("CH-04")).toEqual({ code, isRemoved: true })
    expect(await wrongIn("CH-04")).toBe(1)
    expect(
      await refused(world.sign(team, team.kwaku, "PL", { workbook: "02G" }))
    ).toBe("This phase cannot be signed yet.")
  })

  it("is also the same part on a project that has not approved it", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const other = await world.start(team.kwaku, team.workspace, {
      title: "Second peeler",
    })

    expect(
      (
        await approvedWorkOf(database, { id: other, serviceTrack: "AC-PD" })
      ).flatMap(({ parts }) => parts)
    ).toEqual([])
  })

  it("lets a thesis be complete once every pick is there", async () => {
    await submitThesis(database, {
      projectId: team.id,
      track: "AC-PD",
      workbook: "02G",
      by: team.kwaku,
      at: NOW,
    })
    expect((await world.pageOf("02G")).isComplete).toBe(true)

    // A chapter about approved phases with no pick is not.
    await database
      .update(toolRecords)
      .set({ payload: { sections: [{ heading: "A", text: "B" }] } })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, "02G-CH-04")
        )
      )
    expect((await world.pageOf("02G")).isComplete).toBe(false)
    expect(await wrongIn("CH-04")).toBe(1)
  })
})

it("keeps its picks with a section that moves", async () => {
  const one = { heading: "One", text: "First.", approved: PUGH }
  const two = { heading: "Two", text: "Second.", approved: RISKS }

  await world.save("02G-CH-04", { sections: [one, two] })
  await world.save("02G-CH-04", { sections: [two, one] })

  expect(await pickOf("CH-04", 0)).toMatchObject({ code: RISKS })
  expect(await pickOf("CH-04", 1)).toMatchObject({ code: PUGH })
})

describe("files to attach", () => {
  async function upload(name: string, contentType = "application/pdf") {
    const [file] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: `${team.id}/${name}`,
        name,
        size: 10,
        contentType,
        uploadedBy: team.kwaku,
        projectId: team.id,
      })
      .returning({ id: files.id })

    return file!.id
  }

  // No permission names X4, so nobody can save it.
  const hold = (state: "draft" | "locked", payload: JsonObject) =>
    database
      .insert(toolRecords)
      .values({ projectId: team.id, toolId: "X4", state, payload })

  it("are the PDF files approved screens hold, by screen and name", async () => {
    const drawing = await upload("DWG-07.pdf")
    const photo = await upload("rig.png", "image/png")

    await hold("locked", {
      drawing: `file:${drawing}`,
      photo: `file:${photo}`,
      secret: "x",
    })

    const { parts, files: found } = await phaseOf("02C")

    expect(found).toMatchObject([
      { code: `X4:${drawing}`, fields: ["drawing"], fileName: "DWG-07.pdf" },
    ])
    expect(found[0]!.name).toMatch(/: DWG-07\.pdf$/)
    // Its hidden field is in no part.
    expect(parts.flatMap(({ fields }) => fields)).toEqual(["drawing", "photo"])

    await world.save("02G-CH-10", {
      sections: [{ heading: "Drawings", text: "Attached." }],
      attachments: `X4:${drawing}`,
    })
    expect((await chapterOf("CH-10")).files).toMatchObject([
      { fileId: drawing, version: 1, isRemoved: false },
    ])
    expect(await wrongIn("CH-10")).toBe(0)
  })

  it("are none that only a draft holds, and such a pick is wrong", async () => {
    const drawing = await upload("DWG-07.pdf")
    const code = `X4:${drawing}`

    await hold("draft", { drawing: `file:${drawing}` })
    expect((await phaseOf("02C")).files).toEqual([])

    await world.save("02G-CH-10", {
      sections: [{ heading: "Drawings", text: "Attached." }],
      attachments: code,
    })
    expect((await chapterOf("CH-10")).files).toEqual([
      { code, isRemoved: true },
    ])
    expect(await wrongIn("CH-10")).toBe(1)
  })
})

describe("a part that prints words of an earlier phase", () => {
  it("marks the thesis once those words change, though its own phase did not", async () => {
    // Its rows name the specifications of P1 they miss.
    await chapter("CH-04", CONCEPTS)

    const before = JSON.stringify(await pickOf("CH-04"))

    await world.changeFirst(async () => {
      await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
        Array.from({ length: 21 }).reduce<JsonObject>(
          (now, _row, row) =>
            withCell(now, "specifications", row, {
              parameter: `Renamed ${row}`,
            }),
          payload
        )
      )
    }, 20)

    expect(JSON.stringify(await pickOf("CH-04"))).not.toBe(before)

    const [mark] = await thesisMarks()

    expect(mark?.changes).toMatchObject([
      { screen: { toolId: CONCEPT_SYNTHESIS }, usedIn: ["02G-CH-04"] },
    ])
  })
})

describe("the parts of the third phase", () => {
  const layout = async () => {
    await database.insert(toolRecords).values(
      [
        { toolId: CONSTR_REQS, payload: sampleConstrReqs },
        { toolId: MATH_GROUPS, payload: sampleMathGroups },
      ].map((record) => ({
        ...record,
        projectId: team.id,
        state: "locked" as const,
      }))
    )

    return (await phaseOf("02C")).parts
  }

  it("each have a name of their own, as those of every phase", async () => {
    await layout()

    const names = (await work()).flatMap(({ parts }) =>
      parts.map(({ name }) => name)
    )

    expect(names.filter((name) => name.includes("Totals (")).length).toBe(6)
    expect(names).toEqual([...new Set(names)])
  })

  it("have the line of the winning concept as the screen shows it, also while P2 is open", async () => {
    const winner = (parts: Awaited<ReturnType<typeof layout>>) =>
      JSON.stringify(
        parts.find(({ fields }) => fields.includes("winningConcept"))?.sections
      )

    const line = String((await screen(CONSTR_REQS)).worked.winningConcept)
    const parts = await layout()

    expect(line).toMatch(/^C1 /)
    expect(winner(parts)).toContain(line)

    await reopenSecond()
    expect(winner((await phaseOf("02C")).parts)).toContain(line)
  })
})

it("reads the approved work once for all chapters", async () => {
  // How often the approvals are read, which is once for each reading.
  const count = async () => {
    const query = vi.spyOn(Client.prototype, "query")

    await world.pageOf("02G")

    const reads = query.mock.calls.filter((call) =>
      JSON.stringify(call[0]).includes("thesis_only_reason")
    ).length

    query.mockRestore()

    return reads
  }

  await chapter("CH-04", PUGH)

  const one = await count()

  expect(one).toBeGreaterThan(0)
  await chapter("CH-05", PUGH)
  await chapter("CH-09", PUGH)
  expect(await count()).toBe(one)
})

it("marks nothing for a change to the first phase that no chapter picked", async () => {
  await chapter("CH-03", SPEC)
  await world.changeFirst(() => world.save(DESIGN_BRIEF, withRate(180)), 20)
  expect(await thesisMarks()).toEqual([])
})
