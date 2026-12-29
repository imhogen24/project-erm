import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  notifications,
  personProjectRoles,
  phaseSubmissions,
  projectLinks,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import type { PhaseResult } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import {
  DESIGN_BASIS,
  DESIGN_BRIEF,
  MASTER_SPEC,
  RESEARCH_VAULT,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { startingValues } from "@/server/phases/starting-values"
import type { Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { LATER_WORK } from "@/lib/design-handoffs"

import {
  ALONE,
  BOTH,
  createResearchDesignWorld,
  HANDED_ON,
} from "./testing-research"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createResearchDesignWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.proven()
})

afterAll(async () => {
  await database.pool.end()
})

const shown = async (actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId: RESEARCH_VAULT },
  }))!

const statuses = async () =>
  tableOf((await shown()).worked, "handoffs").map(({ status }) => status)

const saveVault = (vault = HANDED_ON) =>
  saveScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId: RESEARCH_VAULT, values: vault },
  })

const putLast = (state: "open" | "in_review") =>
  database
    .update(projectPhases)
    .set({ state })
    .where(
      and(
        eq(projectPhases.projectId, team.id),
        eq(projectPhases.workbook, "04H")
      )
    )

const NOT_THERE = /is no longer in the approved work/

const FREE = "Academy Free allows 1 active project."

const linksNow = () => database.select().from(projectLinks)

describe("research that has no final approval", () => {
  it("starts nothing while its last phase is open or in review", async () => {
    await saveVault()

    for (const state of ["open", "in_review"] as const) {
      await putLast(state)
      expect((await world.listOf(team)).rows).toEqual([])
      expect(await statuses()).toEqual([
        "After final approval",
        "After final approval",
        "No project",
      ])

      for (const id of ["HND-01", "HND-02"]) {
        expect((await world.formOf(team, id)).refused).toMatch(NOT_THERE)
        await expect(world.startAnyway(team, id)).rejects.toThrow(NOT_THERE)
      }
    }

    expect(await linksNow()).toEqual([])
    expect(await world.readyNews(team)).toEqual([])
  })
})

describe("research with its final approval", () => {
  it("lists what becomes a design, tells the leader once and follows each project", async () => {
    await world.finish(team)

    const { rows, whyNone, paidDesign } = await world.listOf(team)

    expect(
      rows.map(({ result, status, start }) => [result.id, status, start])
    ).toEqual([
      ["HND-01", "waiting", { refused: undefined }],
      ["HND-02", "waiting", { refused: undefined }],
    ])
    expect(whyNone).toBeUndefined()
    // GHS 200 pays for no design.
    expect(paidDesign).toBeUndefined()
    expect(await statuses()).toEqual([
      "Ready to start",
      "Ready to start",
      "No project",
    ])

    // On Academy Free, where the research took the only place until it was finished.
    const news = await world.readyNews(team)

    expect(news.map(({ personId, title }) => [personId, title])).toEqual([
      [team.kwaku, "2 results can start a linked project"],
    ])
    expect(
      await database
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.projectId, team.id),
            eq(notifications.personId, team.kwaku),
            eq(notifications.kind, "phase_approved")
          )
        )
    ).not.toHaveLength(0)

    const line = await world.start(team, "HND-02")
    const { requestId, serviceTrack } = await world.projectOf(line)

    expect(serviceTrack).toBe("AC-PR-B")
    expect(await statuses()).toEqual([
      "Ready to start",
      `Started, ${requestId}`,
      "No project",
    ])
    // One handoff starts one project at a time, and the plan has room for one.
    await expect(world.startAnyway(team, "HND-02")).rejects.toThrow(/started/)
    expect((await world.listOf(team)).whyNone).toBe(FREE)
    await expect(world.startAnyway(team, "HND-01")).rejects.toThrow(FREE)

    // The PDF and the export say the same as the page.
    const [record] = await database
      .select({ id: toolRecords.id })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, RESEARCH_VAULT)
        )
      )

    const by = { ctx: ctx(team.lecturer), input: { recordId: record!.id } }
    const { content } = await screenContent(by)

    const table = content.sections.find(
      ({ title }) => title === "What should follow"
    )

    expect(table).toMatchObject({ kind: "table" })
    expect(
      table?.kind === "table" && [
        table.rows.map((row) => row.at(-1)),
        table.tones?.at(-1),
      ]
    ).toEqual([
      ["Ready to start", `Started, ${requestId}`, "No project"],
      { [`Started, ${requestId}`]: "done" },
    ])
    expect(JSON.stringify((await screenDataOf(by)).data)).toContain(
      `Started, ${requestId}`
    )

    await world.closeEarly(team, line)
    expect((await statuses())[1]).toBe("Ready to start")

    const design = await world.start(team, "HND-01")

    await (
      await finishing(design)
    )()
    expect((await statuses())[0]).toBe(
      `Finished, ${(await world.projectOf(design)).requestId}`
    )
    // The closed one can start again.
    await world.start(team, "HND-02")
  })

  it("fills in the first screens of a product design, and the design basis of a line", async () => {
    await world.finish(team)

    const { requestId } = await world.projectOf(team.id)

    const startOf = (projectId: string, toolId: string) =>
      startingValues(ctx(team.kwaku), { projectId, toolId })

    const design = await world.start(team, "HND-01")

    expect(await startOf(design, DESIGN_BRIEF)).toMatchObject({
      backgroundContext:
        'The rig dried mash to 11.5 to 12.2% moisture at 35 kg/hr. From the research "Dryer".',
      problemStatement: expect.stringContaining("Still to solve: "),
    })
    expect(
      tableOf(await startOf(design, SYSTEM_REQS), "requirements")[0]
    ).toMatchObject({
      statement: "Sanitary industrial auger that does not bridge at full size",
      rationale: `From ${requestId}, HND-01`,
    })
    expect(
      tableOf(await startOf(design, MASTER_SPEC), "specifications")
        .slice(0, 2)
        .map(({ target }) => target)
    ).toEqual([1000, 2])
    await world.closeEarly(team, design)

    const line = await world.start(team, "HND-02")
    const basis = await startOf(line, DESIGN_BASIS)

    expect(
      tableOf(basis, "designBasis").map(({ value, standard }) => [
        value,
        standard,
      ])
    ).toEqual([
      ...[1000, 42, 12].map((value) => [value, `From ${requestId}, HND-02`]),
      ...[1, 2, 3].map(() => [undefined, undefined]),
    ])
    expect(tableOf(basis, "otherParameters")).toHaveLength(2)

    // After the first save the values are the team's own.
    await world.bringToFirstPhase(team, line)
    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: line,
        toolId: DESIGN_BASIS,
        values: {
          ...basis,
          designBasis: tableOf(basis, "designBasis").map((row) =>
            row.id === "PDB-01" ? { ...row, value: 900 } : row
          ),
        },
      },
    })

    const saved = (await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: line, toolId: DESIGN_BASIS },
    }))!

    expect(tableOf(saved.worked, "designBasis")[0]).toMatchObject({
      value: 900,
      lock: "Pending",
    })
    expect(saved.worked).toMatchObject({ drySolidsIn: "522 kg/hr" })
  })

  it("tells nobody of results when every handoff is later work", async () => {
    await world.finish(team, {
      vault: {
        handoffs: tableOf(HANDED_ON, "handoffs").map((row) => ({
          ...row,
          becomes: LATER_WORK,
        })),
      },
    })

    expect(await world.statusOf(team.id)).toBe("completed")
    expect(await world.readyNews(team)).toEqual([])
    expect(await statuses()).toEqual(["No project", "No project", "No project"])
    expect((await world.listOf(team)).rows).toEqual([])
  })

  it("tells nobody of results after a thesis-only pass", async () => {
    await decide("04F", "disproved", true)
    await world.finish(team)

    expect(await world.statusOf(team.id)).toBe("completed")
    expect(await world.readyNews(team)).toEqual([])
    expect(await statuses()).toEqual(["Blocked", "Blocked", "No project"])
  })

  it("is read by everyone on the project, and by nobody else", async () => {
    const observer = await world.addPerson("Ama Observer", "obs@x.example")
    const staff = await world.addPerson("Efe Staff", "ops@x.example")

    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: observer, role: "Observer" })
    await world.finish(team, { choice: BOTH })

    for (const actor of [team.kwaku, team.esi, team.lecturer]) {
      expect((await world.listOf(team, actor)).paidDesign).toEqual({})
    }

    const seen = await world.listOf(team, observer)

    expect(seen.rows).toHaveLength(2)
    expect(seen.rows.some(({ start }) => start)).toBe(false)
    expect(seen.paidDesign).toBeUndefined()
    await expect(world.listOf(team, staff)).rejects.toThrow("Page not found")
  })
})

const finishing = async (design: string) => {
  const approve = await world.bringToLastPhase(team, design)

  await world.pay({ id: design, kwaku: team.kwaku }, ALONE)

  return approve
}

// A phase that was decided so after everything else, as a change does.
const decide = (
  workbook: Workbook,
  result: PhaseResult,
  isThesisOnly: boolean
) =>
  database.insert(phaseSubmissions).values({
    projectId: team.id,
    workbook,
    submittedBy: team.kwaku,
    submittedAt: at(15),
    decision: "approved",
    decidedBy: team.lecturer,
    decidedAt: at(15),
    checkResults: [],
    limitValues: {},
    result,
    resultFound: {
      found: "What the screen says",
      screen: { toolId: `${workbook}-P1`, name: "The screen" },
    },
    ...(isThesisOnly && {
      isThesisOnly,
      thesisOnlyReason: "The numbers are clear. Write it up.",
      ...(result === "tests_failed" && {
        asksThesisOnly: true,
        failedTests: [
          {
            id: "DEM-02",
            name: "Final moisture",
            kind: "Performance",
            needed: "At most 12",
            found: "15",
            screen: { toolId: "04G-P7.5", name: "The screen" },
            why: "It rained.",
            next: "Try again.",
          },
        ],
      }),
    }),
  })

describe("research that ended badly", () => {
  it.each<[Workbook, PhaseResult, boolean, string]>([
    ["04E", "not_feasible", true, "P5 ended with a thesis-only pass"],
    ["04E", "not_enough_evidence", true, "P5 ended with a thesis-only pass"],
    ["04F", "disproved", true, "P6 ended with a thesis-only pass"],
    ["04G", "tests_failed", true, "P7 ended with a thesis-only pass"],
    ["04F", "disproved", false, "P6 disproved the idea"],
  ])(
    "starts nothing after %s %s (thesis only: %s), also through a direct call",
    async (workbook, result, isThesisOnly, sentence) => {
      const refused = `${sentence}, so this project cannot feed a linked project.`

      await saveVault()
      await decide(workbook, result, isThesisOnly)
      expect(await statuses()).toEqual(["Blocked", "Blocked", "No project"])

      await approveByHand()
      expect(await statuses()).toEqual(["Blocked", "Blocked", "No project"])
      expect((await world.listOf(team)).whyNone).toBe(refused)

      for (const id of ["HND-01", "HND-02"]) {
        expect(await world.formOf(team, id)).toEqual({ refused })
        await expect(world.startAnyway(team, id)).rejects.toThrow(refused)
      }

      expect(await linksNow()).toEqual([])
    }
  )
})

// The last phase and the project as a final approval leaves them.
async function approveByHand() {
  await database
    .update(projectPhases)
    .set({ state: "approved", approvedAt: at(16) })
    .where(
      and(
        eq(projectPhases.projectId, team.id),
        eq(projectPhases.workbook, "04H")
      )
    )
  await database
    .update(projects)
    .set({ status: "completed" })
    .where(eq(projects.id, team.id))
}
