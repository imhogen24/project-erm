import { systemActor } from "@imhogen/engine/system"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  people,
  personProfiles,
  workspaceMembers,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { AccountDetails } from "@/lib/account-details"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"

import { isSetUp } from "./is-set-up"
import { savePersonDetails } from "./save-person-details"
import { setUpAccount } from "./set-up-account"

const database = createTestDatabase()

// The sheet's own answers, with a whole phone number.
const ANSWERS: AccountDetails = {
  persona: "student",
  phone: "+233 24 123 4567",
  university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
  department: "Mechanical",
  workspaceName: "KNUST MechEng Capstone 2026",
}

let yaw: string

async function addPerson(email: string, emailVerified = true) {
  const [person] = await database
    .insert(people)
    .values({ name: "Yaw Frimpong", email, emailVerified })
    .returning()

  return person!.id
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  yaw = await addPerson("yaw@example.com")
})

afterAll(async () => {
  await database.pool.end()
})

const as = (actor: string) => ({ database, actor })

const send = (answers: Partial<AccountDetails> = {}, actor = yaw) =>
  setUpAccount({ ctx: as(actor), input: { ...ANSWERS, ...answers } })

const saved = async () => ({
  profiles: await database.select().from(personProfiles),
  workspaces: await database.select().from(workspaces),
})

const NOTHING = { profiles: [], workspaces: [] }

describe("setting up an account", () => {
  it("saves who the person is and makes their workspace, on Academy Free", async () => {
    expect(await isSetUp({ ctx: as(yaw) })).toBe(false)

    const workspace = await send()

    expect(workspace).toMatchObject({
      name: "KNUST MechEng Capstone 2026",
      plan: "academy_free",
      createdBy: yaw,
    })
    expect(await saved()).toEqual({
      profiles: [
        {
          personId: yaw,
          persona: "student",
          phone: "+233241234567",
          university: ANSWERS.university,
          department: "Mechanical",
          filledInAt: expect.any(Date),
        },
      ],
      workspaces: [workspace],
    })
    expect(await database.select().from(workspaceMembers)).toMatchObject([
      { workspaceId: workspace!.id, personId: yaw, role: "owner" },
    ])
    expect(await database.select().from(notifications)).toEqual([])
    expect(await isSetUp({ ctx: as(yaw) })).toBe(true)
  })

  // S1-CHK-01: one missing is BLOCKED.
  it.each([
    [
      "phone",
      "",
      "Enter the number with its country code, such as +233 24 123 4567.",
    ],
    [
      "phone",
      "024 123 4567",
      "Enter the number with its country code, such as +233 24 123 4567.",
    ],
    ["university", "  ", "Choose your university, or type its name."],
    ["university", "a".repeat(121), "Use at most 120 characters."],
    ["department", "", "Choose your department."],
    ["department", "Civil", "Choose your department."],
    ["workspaceName", "  ", "Name your workspace."],
    ["workspaceName", "a".repeat(81), "Use at most 80 characters."],
  ])(
    "is refused with the %s %j, and saves nothing",
    async (field, value, message) => {
      await expect(send({ [field]: value })).rejects.toMatchObject({
        code: "INVALID_INPUT",
        message,
      })
      expect(await saved()).toEqual(NOTHING)
    }
  )

  // S1-CHK-01: Pending is BLOCKED.
  it("is refused until the email is confirmed", async () => {
    const pending = await addPerson("pending@example.com", false)

    await expect(send({}, pending)).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(await saved()).toEqual(NOTHING)
  })

  it("saves neither when the workspace cannot be made", async () => {
    await database.pool.query(
      "ALTER TABLE workspaces ADD CONSTRAINT refuse_all CHECK (name = '') NOT VALID"
    )

    try {
      await expect(send()).rejects.toThrow()
    } finally {
      await database.pool.query(
        "ALTER TABLE workspaces DROP CONSTRAINT refuse_all"
      )
    }

    expect(await saved()).toEqual(NOTHING)
    expect((await send())?.name).toBe(ANSWERS.workspaceName)
  })

  it("makes one workspace when sent twice, at once or later, and answers with it", async () => {
    const [first, second] = await Promise.all([
      send(),
      send({ workspaceName: "From another tab" }),
    ])

    const later = await send({ persona: "lecturer", workspaceName: "Later" })
    const { profiles, workspaces: made } = await saved()

    expect(made).toHaveLength(1)
    expect([first, second, later]).toEqual([made[0], made[0], made[0]])
    expect(profiles).toMatchObject([{ persona: "student" }])
  })

  it("allows the same phone and the same workspace name twice", async () => {
    const esi = await addPerson("esi@example.com")

    await send()
    await send({}, esi)

    expect((await saved()).workspaces.map(({ name }) => name)).toEqual([
      ANSWERS.workspaceName,
      ANSWERS.workspaceName,
    ])
  })

  it("is still asked of a member of another's workspace, who then owns one too", async () => {
    const esi = await addPerson("esi@example.com")

    const { id } = await createWorkspace({
      ctx: as(esi),
      input: { name: "Esi's" },
    })

    await addWorkspaceMember({
      ctx: as(esi),
      input: { workspaceId: id, personId: yaw },
    })

    expect(await isSetUp({ ctx: as(yaw) })).toBe(false)

    const own = await send()

    expect(own).toMatchObject({ createdBy: yaw })
    expect(
      await database
        .select({ role: workspaceMembers.role })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.personId, yaw))
        .orderBy(workspaceMembers.joinedAt)
    ).toEqual([{ role: "member" }, { role: "owner" }])
  })
})

// For a lecturer a team invites, in a later stage.
describe("saving a person's details alone", () => {
  // It takes only the details: the name in here is left alone.
  const details = ANSWERS

  it("sets them up with no workspace, inside a transaction that can still undo it", async () => {
    const save = (undo: boolean) =>
      database.transaction(async (transaction) => {
        await savePersonDetails({
          ctx: { database: transaction, actor: yaw },
          input: details,
        })

        if (undo) {
          transaction.rollback()
        }
      })

    await expect(save(true)).rejects.toThrow()
    expect(await saved()).toEqual(NOTHING)

    await save(false)
    expect(await isSetUp({ ctx: as(yaw) })).toBe(true)
    expect((await saved()).workspaces).toEqual([])
    // Sending the form after that makes none either.
    expect(await send()).toBeUndefined()
    expect((await saved()).workspaces).toEqual([])
  })

  it("is refused for the System", async () => {
    await expect(
      savePersonDetails({ ctx: as(systemActor), input: details })
    ).rejects.toThrow()
  })
})
