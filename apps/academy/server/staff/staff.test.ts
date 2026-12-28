import { systemActor } from "@imhogen/engine/system"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  accessLog,
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { isSetUp } from "@/server/accounts/is-set-up"

import { addStaff, removeStaff } from "./staff"

const database = createTestDatabase()

const EMAIL = "ops@imhogen.example"

async function addPerson(email: string, emailVerified = true) {
  const [person] = await database
    .insert(people)
    .values({ name: "Ama Owusu", email, emailVerified })
    .returning()

  return person!.id
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const saved = async () => ({
  roles: await database.select().from(personCompanyRoles),
  log: await database
    .select({
      actorId: accessLog.actorId,
      action: accessLog.action,
      personId: accessLog.personId,
      email: accessLog.email,
      roles: accessLog.roles,
    })
    .from(accessLog),
})

describe("IMHOGEN's staff", () => {
  it("are given and lose the role, each with one log line, and need no setup", async () => {
    const ama = await addPerson(EMAIL)
    const ctx = { database, actor: ama }

    const line = {
      actorId: systemActor,
      personId: ama,
      email: EMAIL,
      roles: ["IMHOGEN"],
    }

    expect(await isSetUp({ ctx })).toBe(false)
    expect(await addStaff(database, " Ops@imhogen.example")).toBe(true)
    expect(await addStaff(database, EMAIL)).toBe(false)
    expect(await isSetUp({ ctx })).toBe(true)
    expect(await saved()).toEqual({
      roles: [{ personId: ama, role: "IMHOGEN" }],
      log: [{ ...line, action: "roles_added" }],
    })

    expect(await removeStaff(database, EMAIL)).toBe(true)
    expect(await removeStaff(database, EMAIL)).toBe(false)
    expect(await isSetUp({ ctx })).toBe(false)
    expect(await saved()).toEqual({
      roles: [],
      log: [
        { ...line, action: "roles_added" },
        { ...line, action: "roles_removed" },
      ],
    })
  })

  it("are finance staff apart from that, and may be both", async () => {
    const ama = await addPerson(EMAIL)

    expect(await addStaff(database, EMAIL)).toBe(true)
    expect(await addStaff(database, EMAIL, "Finance")).toBe(true)
    expect(await addStaff(database, EMAIL, "Finance")).toBe(false)
    expect(await removeStaff(database, EMAIL)).toBe(true)

    const { roles, log } = await saved()

    expect(roles).toEqual([{ personId: ama, role: "Finance" }])
    expect(log.map(({ action, roles }) => [action, roles])).toEqual([
      ["roles_added", ["IMHOGEN"]],
      ["roles_added", ["Finance"]],
      ["roles_removed", ["IMHOGEN"]],
    ])
  })

  it("are never someone with no account, or an unconfirmed one", async () => {
    await addPerson("waiting@imhogen.example", false)

    for (const email of ["nobody@imhogen.example", "waiting@imhogen.example"]) {
      await expect(addStaff(database, email)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: `No account has the confirmed email ${email}.`,
      })
    }

    expect(await saved()).toEqual({ roles: [], log: [] })
  })

  it("are never a student, by their profile or by a role on a project", async () => {
    await database.insert(personProfiles).values({
      personId: await addPerson("profile@university.example"),
      persona: "student",
      phone: "+233241234567",
      university: "KNUST",
      department: "Mechanical",
    })

    const [project] = await database
      .insert(projects)
      .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
      .returning()

    await database.insert(personProjectRoles).values({
      personId: await addPerson("role@university.example"),
      projectId: project!.id,
      role: "TE",
    })

    for (const name of ["profile", "role"]) {
      await expect(
        addStaff(database, `${name}@university.example`)
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })
      await expect(
        addStaff(database, `${name}@university.example`, "Finance")
      ).rejects.toMatchObject({
        code: "INVALID_INPUT",
        message: `${name}@university.example is a student's account, so it cannot be finance staff.`,
      })
    }

    expect(await saved()).toEqual({ roles: [], log: [] })
  })
})
