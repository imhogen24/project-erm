import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projects,
  supervisorLog,
  type Role,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { LecturerFields } from "@/lib/supervisor-fields"
import { isStudent } from "@/server/supervisors/is-student"

import { makeLecturer } from "./make-lecturer"

const database = createTestDatabase()

const EMAIL = "selorm.agbeko@university.example"

const REASON = "Left the form on Student"

const ON_TEAM = {
  message:
    "This person is a student on a team, so the account stays a student's.",
}

let ama: string

let selorm: string

async function addPerson(
  email: string,
  persona?: "student" | "lecturer",
  phone = "+233261234567"
) {
  const [person] = await database
    .insert(people)
    .values({ name: "Dr. Selorm Agbeko", email, emailVerified: true })
    .returning()

  if (persona) {
    await database.insert(personProfiles).values({
      persona,
      phone,
      personId: person!.id,
      university: "KNUST",
      department: "Mechanical",
    })
  }

  return person!.id
}

async function giveRole(personId: string, role: Role) {
  const [project] = await database
    .insert(projects)
    .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
    .returning()

  await database
    .insert(personProjectRoles)
    .values({ projectId: project!.id, personId, role })
}

const change = (input: Partial<LecturerFields> = {}, actor = ama) =>
  makeLecturer({
    ctx: { database, actor },
    input: { email: EMAIL, reason: REASON, ...input },
  })

const personaOf = async (personId: string) => {
  const [profile] = await database
    .select({ persona: personProfiles.persona })
    .from(personProfiles)
    .where(eq(personProfiles.personId, personId))

  return profile?.persona
}

const log = () => database.select().from(supervisorLog)

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  ama = await addPerson("ops@imhogen.example")
  await database
    .insert(personCompanyRoles)
    .values({ personId: ama, role: "IMHOGEN" })
  selorm = await addPerson(EMAIL, "student")
})

afterAll(async () => {
  await database.pool.end()
})

describe("changing an account to lecturer", () => {
  it("lets them supervise, and logs the person and the reason, with no group and no request", async () => {
    expect(await isStudent(database, { email: EMAIL })).toBe(true)

    await change({ email: ` ${EMAIL.toUpperCase()}`, reason: ` ${REASON} ` })

    expect(await personaOf(selorm)).toBe("lecturer")
    expect(await isStudent(database, { email: EMAIL })).toBe(false)
    expect(await log()).toMatchObject([
      {
        action: "account_made_lecturer",
        actorId: ama,
        personId: selorm,
        reason: REASON,
        groupId: null,
        requestId: null,
        oldValue: { persona: "student" },
        newValue: { persona: "lecturer" },
      },
    ])
    // It is what the account says, and no role.
    expect(await database.select().from(personProjectRoles)).toEqual([])
    expect(await database.select().from(personCompanyRoles)).toHaveLength(1)
  })

  it("changes nobody else's account", async () => {
    const other = await addPerson("other@university.example", "student")

    await change()
    expect(await personaOf(other)).toBe("student")
  })

  it("refuses a student on any team, whatever the role, and whatever the account says", async () => {
    await giveRole(selorm, "TE")
    await expect(change()).rejects.toMatchObject(ON_TEAM)
    expect(await personaOf(selorm)).toBe("student")

    await database.update(personProfiles).set({ persona: "lecturer" })
    await expect(change()).rejects.toMatchObject(ON_TEAM)
    expect(await log()).toEqual([])
  })

  it("refuses an email with no account, one not set up, and a second change", async () => {
    await addPerson("new@university.example")

    for (const [email, message] of [
      ["nobody@university.example", "No account uses this email."],
      [
        "new@university.example",
        "This account is not set up yet. Ask them to choose Lecturer when they set it up.",
      ],
    ] as const) {
      await expect(change({ email })).rejects.toMatchObject({ message })
    }

    await change()
    await expect(change()).rejects.toMatchObject({
      message: "This account is a lecturer already.",
    })
    expect(await log()).toHaveLength(1)
  })

  it("needs an email and a reason of at most 300 characters", async () => {
    for (const [input, message] of [
      [{ email: "selorm" }, "Enter a full email address."],
      [{ reason: " " }, "Say why this is a lecturer's account."],
      [{ reason: "r".repeat(301) }, "Use at most 300 characters."],
    ] as const) {
      await expect(change(input)).rejects.toMatchObject({ message })
    }

    expect(await personaOf(selorm)).toBe("student")
  })

  it("is only for IMHOGEN's staff", async () => {
    const akua = await addPerson("akua@university.example", "lecturer")

    for (const actor of [akua, selorm]) {
      await expect(change({}, actor)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Page not found",
      })
    }

    expect(await personaOf(selorm)).toBe("student")
    expect(await log()).toEqual([])
  })
})
