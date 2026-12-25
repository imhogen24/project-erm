import { systemActor } from "@imhogen/engine/system"
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  people,
  workspaceLog,
  workspaceMembers,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"

import { addWorkspaceMember } from "./add-workspace-member"
import { createWorkspace } from "./create-workspace"
import { listWorkspacesOf } from "./list-workspaces-of"
import { setWorkspacePlan } from "./set-workspace-plan"
import { withWorkspace } from "./with-workspace"

const database = createTestDatabase()

const NAME = "KNUST MechEng Capstone 2026"

const NOBODY = "11111111-1111-4111-8111-111111111111"

let kwaku: string

let esi: string

async function addPerson(name: string, email: string) {
  const [person] = await database
    .insert(people)
    .values({ name, email })
    .returning()

  return person!.id
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  kwaku = await addPerson("Kwaku Boateng", "kwaku@example.com")
  esi = await addPerson("Esi Mansah", "esi@example.com")
})

afterAll(async () => {
  await database.pool.end()
})

const as = (actor: string) => ({ database, actor })

const make = (name = NAME, owner = kwaku) =>
  createWorkspace({ ctx: as(owner), input: { name } })

const add = (workspaceId: string, personId = esi, actor = kwaku) =>
  addWorkspaceMember({ ctx: as(actor), input: { workspaceId, personId } })

const logOf = (workspaceId: string) =>
  database
    .select()
    .from(workspaceLog)
    .where(eq(workspaceLog.workspaceId, workspaceId))
    .orderBy(asc(workspaceLog.createdAt))

describe("createWorkspace", () => {
  it("makes a workspace on Academy Free with its owner and one log line", async () => {
    const workspace = await make(`  ${NAME} `)

    expect(workspace).toMatchObject({
      name: NAME,
      plan: "academy_free",
      planEndsOn: null,
      ownLimits: {},
      createdBy: kwaku,
      createdAt: expect.any(Date),
    })
    expect(await database.select().from(workspaceMembers)).toEqual([
      {
        workspaceId: workspace.id,
        personId: kwaku,
        role: "owner",
        joinedAt: expect.any(Date),
      },
    ])
    expect(await logOf(workspace.id)).toMatchObject([
      { action: "created", actorId: kwaku },
    ])
    expect(await database.select().from(notifications)).toEqual([])
  })

  it.each([
    ["only spaces", "   ", "Give the workspace a name."],
    [
      "81 characters",
      "a".repeat(81),
      "A workspace name is at most 80 characters.",
    ],
  ])("refuses a name of %s", async (_name, name, message) => {
    await expect(make(name)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message,
    })
    expect(await database.select().from(workspaces)).toEqual([])
  })

  it("accepts a name of 80 characters, not counting spaces around it", async () => {
    const name = "a".repeat(80)

    expect((await make(` ${name} `)).name).toBe(name)
  })

  // The system person can be named as the maker but never as a member, so
  // the second of the three writes fails.
  it("saves nothing when its owner cannot be saved", async () => {
    await expect(make(NAME, systemActor)).rejects.toThrow()

    expect(await database.select().from(workspaces)).toEqual([])
    expect(await database.select().from(workspaceLog)).toEqual([])
  })
})

describe("addWorkspaceMember", () => {
  it("adds Esi once and tells her once, however often she is added", async () => {
    const { id } = await make()

    await add(id)
    await add(id)

    expect(
      await database
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.personId, esi))
    ).toEqual([{ role: "member" }])
    expect(await database.select().from(notifications)).toMatchObject([
      {
        personId: esi,
        kind: "added_to_workspace",
        title: "You were added to KNUST MechEng Capstone 2026",
        path: `/w/${id}`,
      },
    ])
    expect(await logOf(id)).toMatchObject([
      { action: "created" },
      { action: "member_added", actorId: kwaku, personId: esi },
    ])
  })

  it("adds a person once when two add them at the same moment", async () => {
    const { id } = await make()

    await Promise.all([add(id), add(id)])

    expect(await database.select().from(notifications)).toHaveLength(1)
    expect(await logOf(id)).toHaveLength(2)
  })

  it("does not tell a person who added themselves", async () => {
    const { id } = await make()

    await add(id, esi, esi)

    expect(await database.select().from(workspaceMembers)).toHaveLength(2)
    expect(await database.select().from(notifications)).toEqual([])
  })

  it("leaves the owner the owner", async () => {
    const { id } = await make()

    await add(id, kwaku, esi)

    expect(await database.select().from(workspaceMembers)).toMatchObject([
      { personId: kwaku, role: "owner" },
    ])
    expect(await logOf(id)).toHaveLength(1)
  })

  it("refuses a workspace or a person that does not exist, and the System", async () => {
    const { id } = await make()

    await expect(add(NOBODY)).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(add(id, NOBODY)).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(add(id, systemActor)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})

describe("setWorkspacePlan", () => {
  it("logs the plan and the own limits, each only when it changed", async () => {
    const { id } = await make()

    const set = (activeProjects?: number) =>
      setWorkspacePlan({
        ctx: as(systemActor),
        input: {
          workspaceId: id,
          plan: "capstone_pro",
          endsOn: "2026-06-30",
          ownLimits:
            activeProjects === undefined ? undefined : { activeProjects },
        },
      })

    await set()
    await set()
    await set(5)
    await set(5)

    // Left out, the own limits stay.
    expect(await set()).toMatchObject({
      plan: "capstone_pro",
      planEndsOn: "2026-06-30",
      ownLimits: { activeProjects: 5 },
    })
    expect(await logOf(id)).toMatchObject([
      { action: "created" },
      {
        action: "plan_changed",
        actorId: systemActor,
        oldValue: { plan: "academy_free", endsOn: null },
        newValue: { plan: "capstone_pro", endsOn: "2026-06-30" },
      },
      {
        action: "own_limits_changed",
        actorId: systemActor,
        oldValue: {},
        newValue: { activeProjects: 5 },
      },
    ])
  })

  it.each([
    ["a date that is not one", { endsOn: "2026-02-30" }],
    ["a limit below zero", { ownLimits: { activeProjects: -1 } }],
  ])("refuses %s", async (_name, wrong) => {
    const { id } = await make()

    await expect(
      setWorkspacePlan({
        ctx: as(systemActor),
        input: { workspaceId: id, plan: "studio_ai", endsOn: null, ...wrong },
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(await logOf(id)).toHaveLength(1)
  })

  it("refuses a workspace that does not exist", async () => {
    await expect(
      setWorkspacePlan({
        ctx: as(systemActor),
        input: { workspaceId: NOBODY, plan: "studio_ai", endsOn: null },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })
})

describe("listWorkspacesOf", () => {
  it("lists only the person's own, in the order they joined", async () => {
    const first = await make("Made first, joined last")
    const second = await make("Joined first")

    await make("Not Esi's")
    await add(second.id)
    await make("Esi's own", esi)
    await add(first.id)

    const list = await listWorkspacesOf({ ctx: as(esi) })

    expect(list.map(({ workspace, role }) => [workspace.name, role])).toEqual([
      ["Joined first", "member"],
      ["Esi's own", "owner"],
      ["Made first, joined last", "member"],
    ])
  })
})

describe("withWorkspace", () => {
  const enter = (
    actor: string,
    input: Parameters<typeof withWorkspace>[0]["input"]
  ) => withWorkspace({ ctx: as(actor), input })

  it("gives the owner and a member the workspace, their role and the plan", async () => {
    const workspace = await make()

    await add(workspace.id)

    for (const [person, role] of [
      [kwaku, "owner"],
      [esi, "member"],
    ] as const) {
      const entered = await enter(person, { workspaceId: workspace.id })

      expect(entered.workspace).toEqual(workspace)
      expect(entered.role).toBe(role)
      expect(entered.plan.name).toBe("Academy Free")
    }
  })

  it("gives Academy Free once the stored plan has ended", async () => {
    const { id } = await make()

    await setWorkspacePlan({
      ctx: as(systemActor),
      input: { workspaceId: id, plan: "studio_ai", endsOn: "2020-01-01" },
    })

    const { workspace, plan } = await enter(kwaku, { workspaceId: id })

    expect(workspace.plan).toBe("studio_ai")
    expect(plan.name).toBe("Academy Free")
  })

  // Asking for a role and a feature Esi lacks shows membership comes first.
  it("refuses someone who is not a member as if there were no workspace", async () => {
    const { id } = await make()

    const refusal = (workspaceId: string) =>
      enter(esi, {
        workspaceId,
        roles: ["owner"],
        feature: "dataImport",
      }).then(
        () => "entered",
        (error) => ({
          name: error.name,
          code: error.code,
          message: error.message,
        })
      )

    const missing = await refusal(NOBODY)

    expect(missing).toEqual({
      name: "EngineError",
      code: "NOT_FOUND",
      message: "Page not found",
    })
    expect(await refusal(id)).toEqual(missing)
    expect(await refusal("not-an-id")).toEqual(missing)
  })

  it("checks the role when asked", async () => {
    const { id } = await make()

    await add(id)

    await expect(
      enter(esi, { workspaceId: id, roles: ["owner"] })
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only the workspace's owner can do this.",
    })
    await expect(
      enter(kwaku, { workspaceId: id, roles: ["owner"] })
    ).resolves.toMatchObject({ role: "owner" })
  })

  it("checks a plan feature when asked", async () => {
    const { id } = await make()
    const input = { workspaceId: id, feature: "dataImport" } as const

    await expect(enter(kwaku, input)).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message: "Academy Free does not include data import.",
    })

    await setWorkspacePlan({
      ctx: as(systemActor),
      input: { workspaceId: id, plan: "capstone_pro", endsOn: null },
    })

    await expect(enter(kwaku, input)).resolves.toMatchObject({
      plan: { name: "Capstone Pro" },
    })
  })
})
