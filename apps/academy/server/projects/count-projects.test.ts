import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { OwnLimits, PlanKey } from "@/db/plans"
import {
  projectDetails,
  projectLinks,
  projectPhases,
  projects,
  workspaces,
  type ServiceTrack,
} from "@/db/schema"

import { placesTaken } from "./count-projects"
import { whyNoNewProject } from "./create-project"
import { createWorld, NOW, type People } from "./testing"

const world = createWorld()

const { database } = world

let who: People

let made = 0

beforeEach(async () => {
  who = await world.setUp()
  made = 0
})

afterAll(async () => {
  await database.pool.end()
})

const FREE = "Academy Free allows 1 active project."

const FREE_MACHINE =
  "Academy Free allows 1 active project, and 1 linked machine project beside each process project."

const PRO = "Capstone Pro allows 3 active projects."

const PRO_MACHINE =
  "Capstone Pro allows 3 active projects, and 1 linked machine project beside each process project."

type There = {
  // The name another one comes from.
  as?: string
  track: ServiceTrack
  status?: "on_hold" | "completed" | "closed"
  from?: string
}

// The projects as they are in the database, some of them linked.
async function put(there: readonly There[]) {
  const ids = new Map<string, string>()

  for (const { as, track, status, from } of there) {
    made += 1

    const [project] = await database
      .insert(projects)
      .values({
        name: `Project ${made}`,
        requestId: `T-${made}`,
        serviceTrack: track,
        status,
      })
      .returning()

    const projectId = project!.id

    await database.insert(projectDetails).values({
      projectId,
      workspaceId: who.workspace,
      problemStatement: "Design and test a safe, high-throughput machine.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-15",
      durationWeeks: 16,
      output: "machine",
      researchFirst: false,
      teamKind: "independent",
    })
    await database
      .insert(projectPhases)
      .values({ projectId, workbook: "03D", openedAt: NOW })

    if (as) {
      ids.set(as, projectId)
    }

    if (from) {
      await database.insert(projectLinks).values({
        projectId,
        sourceProjectId: ids.get(from)!,
        workbook: "03D",
        version: 1,
        resultId: `EQ-${made}`,
        carried: {},
        startedBy: who.kwaku,
        startedAt: NOW,
      })
    }
  }

  return ids
}

async function whyNot(
  plan: PlanKey,
  linked?: { track: ServiceTrack; sourceId: string },
  ownLimits: OwnLimits = {}
) {
  await world.setWorkspace(who.workspace, { plan, ownLimits })

  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, who.workspace))

  return whyNoNewProject(database, workspace!, linked)
}

const line: There = { as: "process", track: "AC-PR-B" }

const machine: There = { track: "AC-PD", from: "process" }

const machineOf = () => ({ from: "process" })

const finished = { status: "completed" } as const

describe("the room for one more project", () => {
  // The table of the issue: the plan, what is open now, what starts, and why not.
  it.each<[string, PlanKey, There[], { from: string } | undefined, string?]>([
    ["machine 1 beside a process", "academy_free", [line], machineOf()],
    [
      "machine 2 beside a process and machine 1",
      "academy_free",
      [line, machine],
      machineOf(),
      FREE_MACHINE,
    ],
    [
      "machine 2 once machine 1 is finished",
      "academy_free",
      [line, { ...machine, ...finished }],
      machineOf(),
    ],
    [
      "machine 2 beside machine 1 once the process is finished",
      "academy_free",
      [{ ...line, ...finished }, machine],
      machineOf(),
      FREE,
    ],
    [
      "machine 2 with nothing open once the process is finished",
      "academy_free",
      [
        { ...line, ...finished },
        { ...machine, ...finished },
      ],
      machineOf(),
    ],
    [
      "design 1 of a finished research",
      "academy_free",
      [{ ...line, track: "AC-RD", ...finished }],
      machineOf(),
    ],
    [
      "design 2 of a finished research",
      "academy_free",
      [{ ...line, track: "AC-RD", ...finished }, machine],
      machineOf(),
      FREE,
    ],
    [
      "an ordinary project beside a process and machine 1",
      "academy_free",
      [line, machine],
      undefined,
      FREE,
    ],
    [
      "an ordinary project beside a process and machines 1 to 3 on Pro",
      "capstone_pro",
      [line, machine, machine, machine],
      undefined,
      PRO,
    ],
    [
      "machine 3 beside a process and machines 1 and 2 on Pro",
      "capstone_pro",
      [line, machine, machine],
      machineOf(),
    ],
    // Beyond the table.
    [
      "machine 4 beside a process and machines 1 to 3 on Pro",
      "capstone_pro",
      [line, machine, machine, machine],
      machineOf(),
      PRO_MACHINE,
    ],
    [
      "machine 2 while machine 1 is on hold",
      "academy_free",
      [line, { ...machine, status: "on_hold" }],
      machineOf(),
      FREE_MACHINE,
    ],
    [
      "machine 2 once machine 1 was closed early",
      "academy_free",
      [line, { ...machine, status: "closed" }],
      machineOf(),
    ],
    [
      "machine 1 of an improved process",
      "academy_free",
      [{ ...line, track: "AC-PR-A" }],
      machineOf(),
    ],
    [
      "any number on Studio AI",
      "studio_ai",
      [line, machine, machine, machine],
      machineOf(),
    ],
  ])("%s", async (_what, plan, there, adding, refused) => {
    const ids = await put(there)

    expect(
      await whyNot(
        plan,
        adding && { track: "AC-PD", sourceId: ids.get(adding.from)! }
      )
    ).toBe(refused)
  })

  it("names the workspace once a limit is its own", async () => {
    const ids = await put([line, machine, machine])

    expect(
      await whyNot(
        "academy_free",
        { track: "AC-PD", sourceId: ids.get("process")! },
        { machinesBesideProcess: 2 }
      )
    ).toBe(
      "This workspace allows 1 active project, and 2 linked machine projects beside each process project."
    )
  })
})

it("counts each process with its own machines only", () => {
  expect(
    placesTaken(
      [
        { id: "one", track: "AC-PR-B" },
        { id: "two", track: "AC-PR-A" },
        { id: "a", track: "AC-PD", sourceId: "one" },
        { id: "b", track: "AC-PD", sourceId: "one" },
        { id: "c", track: "AC-PD", sourceId: "two" },
        // Another line that came of the first one is no machine.
        { id: "d", track: "AC-PR-B", sourceId: "one" },
      ],
      1
    )
  ).toBe(4)
})
