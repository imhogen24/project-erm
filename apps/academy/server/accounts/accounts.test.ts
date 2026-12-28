import { systemActor } from "@imhogen/engine/system"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  people,
  personCompanyRoles,
  personProfiles,
  projectInvitations,
  projects,
  supervisorContacts,
  supervisorGroups,
  workspaceMembers,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { AccountDetails } from "@/lib/account-details"
import type { InvitationKind } from "@/lib/invitation-fields"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"

import { createFirstWorkspace } from "./create-first-workspace"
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

describe("a contact, who confirms supervisors, setting up their account", () => {
  // The form shows no Workspace Name for them.
  const CONTACT = { workspaceName: "" }

  async function makeContactOf(...kinds: ("department" | "association")[]) {
    const esi = await addPerson("esi@example.com")

    for (const kind of kinds) {
      const [group] = await database
        .insert(supervisorGroups)
        .values({
          kind,
          createdBy: esi,
          ...(kind === "department"
            ? {
                university: ANSWERS.university,
                department: "Mechanical",
                emailDomains: ["example.com"],
              }
            : { name: "MechEng Student Assoc." }),
        })
        .returning()

      await database.insert(supervisorContacts).values({
        groupId: group!.id,
        name: "Yaw Frimpong",
        email: "yaw@example.com",
        position:
          kind === "department" ? "department_contact" : "association_admin",
        howChecked: "Called them",
        addedBy: esi,
      })
    }
  }

  it.each([[["department"]], [["association", "department"]]] as const)(
    "cannot be a student as a contact of %j",
    async (kinds) => {
      await makeContactOf(...kinds)

      await expect(send(CONTACT)).rejects.toMatchObject({
        code: "INVALID_INPUT",
        message: "A student cannot be a department contact.",
      })
      expect(await saved()).toEqual(NOTHING)
    }
  )

  it("is saved as a lecturer with no workspace, whatever name is sent for one", async () => {
    await makeContactOf("department")

    expect(
      await send({ persona: "lecturer", workspaceName: "Mine" })
    ).toBeUndefined()
    expect(await saved()).toMatchObject({
      profiles: [{ personId: yaw, persona: "lecturer" }],
      workspaces: [],
    })
    expect(await isSetUp({ ctx: as(yaw) })).toBe(true)
  })

  it("may be a student as a contact of an association only", async () => {
    await makeContactOf("association")
    await send(CONTACT)

    expect(await saved()).toMatchObject({
      profiles: [{ persona: "student" }],
      workspaces: [],
    })
  })

  it("keeps the workspace they had", async () => {
    const own = await send()

    await makeContactOf("association")
    expect(await send(CONTACT)).toEqual(own)
  })

  async function removeContacts() {
    const [contact] = await database.select().from(supervisorContacts)

    await database
      .update(supervisorContacts)
      .set({ removedAt: new Date(), removedBy: contact!.addedBy })
  }

  const make = (workspaceName = "Yaw's own", actor = yaw) =>
    createFirstWorkspace({ ctx: as(actor), input: { workspaceName } })

  it("makes one workspace once set up and then removed, even when sent twice", async () => {
    await makeContactOf("department")
    await send({ ...CONTACT, persona: "lecturer" })

    // Still a contact, they need none.
    expect(await make()).toBeUndefined()
    expect((await saved()).workspaces).toEqual([])

    await removeContacts()
    await expect(make("  ")).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: "Name your workspace.",
    })

    const both = await Promise.all([make(), make("From another tab")])
    const { workspaces: made } = await saved()

    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ createdBy: yaw, plan: "academy_free" })
    expect([...both, await make("Later")]).toEqual([made[0], made[0], made[0]])
  })

  it("makes none for someone in another's workspace, not set up, or IMHOGEN's staff", async () => {
    await expect(make()).rejects.toMatchObject({ code: "FORBIDDEN" })

    const esi = await addPerson("esi@example.com")

    const theirs = await createWorkspace({
      ctx: as(esi),
      input: { name: "Esi's" },
    })

    await savePersonDetails({ ctx: as(yaw), input: ANSWERS })
    await addWorkspaceMember({
      ctx: as(esi),
      input: { workspaceId: theirs.id, personId: yaw },
    })
    expect(await make()).toMatchObject({ id: theirs.id })

    const ama = await addPerson("ama@example.com")

    await database
      .insert(personCompanyRoles)
      .values({ personId: ama, role: "IMHOGEN" })
    expect(await make("Staff", ama)).toBeUndefined()
    expect((await saved()).workspaces).toHaveLength(1)
  })

  it("is asked for a workspace again once removed", async () => {
    await makeContactOf("department")

    await removeContacts()

    await expect(send(CONTACT)).rejects.toMatchObject({
      message: "Name your workspace.",
    })
    expect(await send()).toMatchObject({ createdBy: yaw })
  })
})

describe("someone invited to a project, setting up their account", () => {
  const LECTURER = { persona: "lecturer", workspaceName: "" } as const

  async function invite(kind: InvitationKind, email = "yaw@example.com") {
    const leader = await addPerson("leader@example.com")

    const [project] = await database
      .insert(projects)
      .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
      .returning()

    await database.insert(projectInvitations).values({
      projectId: project!.id,
      name: "Yaw Frimpong",
      email,
      kind,
      roles: kind === "student" ? ["AN"] : [],
      title:
        kind === "supervisor" || kind === "co_supervisor"
          ? "Lecturer"
          : undefined,
      invitedBy: leader,
      lastSentBy: leader,
    })
  }

  it.each(["supervisor", "co_supervisor", "observer", "mentor"] as const)(
    "as a %s, a lecturer gets no workspace, even with a name sent",
    async (kind) => {
      await invite(kind)

      expect(await send({ ...LECTURER, workspaceName: "Mine" })).toBeUndefined()
      expect(await isSetUp({ ctx: as(yaw) })).toBe(true)
      expect((await saved()).workspaces).toEqual([])
    }
  )

  it("may still say Student, and then names a workspace as always", async () => {
    await invite("supervisor")

    await expect(send({ workspaceName: "" })).rejects.toMatchObject({
      message: "Name your workspace.",
    })
    expect(await send()).toMatchObject({ createdBy: yaw })
  })

  it.each<[string, InvitationKind, string]>([
    ["as a student", "student", "yaw@example.com"],
    ["for another email", "supervisor", "other@example.com"],
  ])("%s, a lecturer names one", async (_name, kind, email) => {
    await invite(kind, email)

    await expect(send(LECTURER)).rejects.toMatchObject({
      message: "Name your workspace.",
    })
  })
})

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
