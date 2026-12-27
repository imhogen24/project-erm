import { createFakeTransport } from "@imhogen/engine/email"
import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  people,
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorListPeople,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "@/db/testing"
import { withSamples } from "@/scripts/db/all-samples"
import { seed as seedWith } from "@/scripts/db/seed-users"

import { decideRequest } from "./decide-request"
import { moveRequestToImhogen } from "./move-request"
import {
  countRequests,
  listRequests,
  type WaitingRequest,
} from "./read-requests"

// Each test seeds a whole database, which is slow on a machine that runs other
// tests at the same time.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

// The lists here are those of the first samples, whatever is added later.
const seed = (url: string) => seedWith(url, withSamples([]))

const database = createTestDatabase()

const AKUA = "department.contact@university.example"

const KOFI = "association.contact@university.example"

const AMA = "ops@imhogen.example"

const ESI = "design.lead@university.example"

const ABENA = "cad.specialist@university.example"

const LECTURER = "supervisor.cl3@university.example"

// Each has a supervisor from the department's list, confirmed at once. The
// latest is first.
const LISTED = [
  "IGA-2026-006",
  "IGA-2026-001",
  "IGA-2026-020",
  "IGA-2026-007",
  "IGA-2026-015",
  "IGA-2026-014",
  "IGA-2026-010",
  "IGA-2026-013",
  "IGA-2026-012",
  "IGA-2026-019",
  "IGA-2026-017",
  "IGA-2026-008",
  "IGA-2026-016",
]

// The latest of the department's.
const KINETICS = "IGA-2026-018"

// Confirmed at once too, from the association's list.
const WORKSHOP = "IGA-2026-011"

// Confirmed by IMHOGEN's staff, 20 working days ago, so it is the last.
const COOPERATIVES = "IGA-2026-009"

const FLOUR = "IGA-2026-002"

const DRYER = "IGA-2026-003"

const SLICER = "IGA-2026-004"

const LAYOUT = "IGA-2026-005"

const as = (actor: string) => ({
  database,
  actor,
  transport: createFakeTransport(),
})

async function idOf(email: string) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return person!.id
}

const list = async (email: string, now?: Date) =>
  listRequests({ ctx: as(await idOf(email)), now })

const counted = async (email: string) =>
  countRequests({ ctx: as(await idOf(email)) })

const codes = (requests: { project: { code: string } }[]) =>
  requests.map(({ project }) => project.code)

// What each box holds, by project.
async function boxes(email: string) {
  const { forImhogen, forContact, decided, count } = await list(email)

  // The menu and the page never disagree.
  expect(await counted(email)).toBe(count)

  return {
    forImhogen: codes(forImhogen),
    forContact: codes(forContact),
    decided: codes(decided),
    count,
  }
}

async function requestOf(code: string) {
  const [found] = await database
    .select({ request: supervisorRequests })
    .from(supervisorRequests)
    .innerJoin(projects, eq(projects.id, supervisorRequests.projectId))
    .where(eq(projects.requestId, code))

  return found!.request
}

const set = async (
  code: string,
  values: Partial<typeof supervisorRequests.$inferInsert>
) =>
  database
    .update(supervisorRequests)
    .set(values)
    .where(eq(supervisorRequests.id, (await requestOf(code)).id))

async function join(code: string, email: string, role: Role) {
  await database.insert(personProjectRoles).values({
    projectId: (await requestOf(code)).projectId,
    personId: await idOf(email),
    role,
  })
}

async function addPerson(name: string, email: string) {
  await database.insert(people).values({ name, email, emailVerified: true })
}

async function makeContact(kind: "department" | "association", email: string) {
  const [group] = await database
    .select({ id: supervisorGroups.id })
    .from(supervisorGroups)
    .where(eq(supervisorGroups.kind, kind))

  await database.insert(supervisorContacts).values({
    groupId: group!.id,
    email,
    name: `Contact ${email}`,
    position:
      kind === "department" ? "department_contact" : "association_admin",
    howChecked: "Called them",
    addedBy: await idOf(AMA),
  })
}

const confirm = async (
  code: string,
  email: string,
  more: { title?: string; isOnStaff?: boolean } = {}
) =>
  decideRequest({
    ctx: as(await idOf(email)),
    input: {
      requestId: (await requestOf(code)).id,
      decision: "confirm",
      ...more,
    },
  })

const seeded = startOf(database, async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl())
})

beforeEach(async () => {
  await seeded()
})

afterAll(async () => {
  await database.pool.end()
})

const NOT_FOUND = { code: "NOT_FOUND", message: "Page not found" }

describe("who sees which requests", () => {
  it("a contact sees what waits for them in their own department", async () => {
    expect(await boxes(AKUA)).toEqual({
      forImhogen: [],
      forContact: [FLOUR],
      // Confirmed from the department's list.
      decided: [KINETICS, ...LISTED, COOPERATIVES],
      count: 1,
    })
    expect((await list(AKUA)).isStaff).toBe(false)
  })

  it("IMHOGEN's staff see every one, the longest wait first, and count only their own", async () => {
    // Two asked at the same moment are in the order of their projects' IDs.
    for (const code of [SLICER, DRYER]) {
      await set(code, { askedAt: new Date("2026-12-01T10:00:00Z") })
    }

    await set(LAYOUT, { askedAt: new Date("2026-11-30T10:00:00Z") })

    expect(await boxes(AMA)).toEqual({
      forImhogen: [LAYOUT, DRYER, SLICER],
      forContact: [FLOUR],
      decided: [KINETICS, WORKSHOP, ...LISTED, COOPERATIVES],
      count: 3,
    })
  })

  it("someone who is both staff and a contact sees, and decides, as staff", async () => {
    await makeContact("department", AMA)

    const seen = await list(AMA)

    expect(seen).toMatchObject({ isStaff: true, count: 3 })
    expect(seen.forContact[0]!.asks).toEqual({ title: false, isOnStaff: false })
    expect(await confirm(FLOUR, AMA)).toMatchObject({ status: "confirmed" })
    // For this project only: nobody new is on a list.
    expect(await database.select().from(supervisorListPeople)).toHaveLength(2)
  })

  it.each([
    ["a student", ESI],
    ["a lecturer", LECTURER],
  ])("%s gets Page not found, and no count", async (_who, email) => {
    await expect(list(email)).rejects.toMatchObject(NOT_FOUND)
    expect(await counted(email)).toBe(0)
  })

  it("a removed contact gets Page not found", async () => {
    await database
      .update(supervisorContacts)
      .set({ removedAt: new Date(), removedBy: await idOf(AMA) })
      .where(eq(supervisorContacts.email, AKUA))

    await expect(list(AKUA)).rejects.toMatchObject(NOT_FOUND)
  })

  it("nobody sees a request of a team they are on, by account or by inbox", async () => {
    // Kofi leads the dryer's team, so it never waited for him. The other team of
    // his association is not his.
    expect(await boxes(KOFI)).toEqual({
      forImhogen: [],
      forContact: [],
      decided: [WORKSHOP],
      count: 0,
    })

    // Not even once it is decided.
    await confirm(DRYER, AMA)
    expect((await boxes(KOFI)).decided).toEqual([WORKSHOP])

    await join(FLOUR, AKUA, "Observer")
    await addPerson("Ama, twice", "ops+private@imhogen.example")
    await join(SLICER, "ops+private@imhogen.example", "Observer")

    expect((await boxes(AKUA)).forContact).toEqual([])
    expect((await boxes(AMA)).forImhogen).toEqual([LAYOUT])
  })

  it("nobody sees a request for themselves as the supervisor", async () => {
    await set(FLOUR, {
      supervisorEmail: "department.contact+me@university.example",
    })
    await set(LAYOUT, { supervisorEmail: AMA })

    expect((await boxes(AKUA)).forContact).toEqual([])
    expect((await boxes(AMA)).forImhogen).not.toContain(LAYOUT)
    expect((await boxes(AMA)).forContact).toEqual([FLOUR])
  })

  it("a contact no longer sees what went to IMHOGEN, waiting or decided", async () => {
    await moveRequestToImhogen({
      ctx: as(systemActor),
      input: { requestId: (await requestOf(FLOUR)).id, reason: "no_answer" },
    })
    expect(await boxes(AKUA)).toMatchObject({ forContact: [], count: 0 })

    await confirm(FLOUR, AMA)
    expect((await boxes(AKUA)).decided).toEqual([
      KINETICS,
      ...LISTED,
      COOPERATIVES,
    ])
  })
})

describe("a waiting request", () => {
  const only = async (code: string, email = AMA): Promise<WaitingRequest> => {
    const { forImhogen, forContact } = await list(email)

    return [...forImhogen, ...forContact].find(
      ({ project }) => project.code === code
    )!
  }

  it("shows the team, the supervisor and how long it waits", async () => {
    await set(FLOUR, { askedAt: new Date("2027-01-04T10:00:00Z") })

    const { forContact } = await list(AKUA, new Date("2027-01-08T08:00:00Z"))

    expect(forContact).toEqual([
      {
        id: (await requestOf(FLOUR)).id,
        project: { name: "Cassava Flour Line, 1,000 kg/hr", code: FLOUR },
        supervisor: {
          name: "Dr. Efua Quaye",
          email: "efua.quaye@university.example",
          phone: null,
        },
        teamKind: "university_course",
        group: "Mechanical, KNUST",
        students: ["Abena Darkoa"],
        isUniversityEmail: true,
        askedAt: new Date("2027-01-04T10:00:00Z"),
        waited: "4 working days",
        imhogenReason: null,
        asks: { title: true, isOnStaff: false },
      },
    ])
  })

  it("names each student once, no one else, and never an email or a phone", async () => {
    await join(FLOUR, ABENA, "CA")
    await join(FLOUR, ESI, "DE")
    await join(FLOUR, LECTURER, "SUP")

    const request = await only(FLOUR, AKUA)
    const text = JSON.stringify(request)

    expect(request.students).toEqual(["Abena Darkoa", "Esi Mansah"])

    for (const hidden of [ABENA, ESI, "+233271234567", "+233201234567"]) {
      expect(text).not.toContain(hidden)
    }
  })

  it("checks the email of a course only", async () => {
    expect(await only(LAYOUT)).toMatchObject({
      isUniversityEmail: false,
      imhogenReason: "no_answer",
    })
    expect(await only(DRYER)).toMatchObject({
      isUniversityEmail: undefined,
      group: "MechEng Student Assoc.",
      imhogenReason: "contact_on_team",
    })
    expect(await only(SLICER)).toMatchObject({
      isUniversityEmail: undefined,
      group: undefined,
      imhogenReason: "independent_team",
    })

    // A course whose department is not in Academy has no domain to match.
    await set(FLOUR, { groupId: null })
    expect((await only(FLOUR)).isUniversityEmail).toBe(false)
  })

  it("asks a contact for a title, and for a yes when a course's email is another one", async () => {
    await set(FLOUR, { supervisorEmail: "n.adjei@mail.example" })
    expect((await only(FLOUR, AKUA)).asks).toEqual({
      title: true,
      isOnStaff: true,
    })
    expect((await only(FLOUR)).asks).toEqual({ title: false, isOnStaff: false })

    await addPerson("Second", "second@university.example")
    await makeContact("association", "second@university.example")
    await set(DRYER, {
      waitsFor: "contact",
      imhogenReason: null,
      movedAt: null,
    })
    expect((await only(DRYER, "second@university.example")).asks).toEqual({
      title: true,
      isOnStaff: false,
    })
  })

  it("asks nothing for someone on the list already, whatever their email", async () => {
    const email = "n.adjei@mail.example"
    const { groupId } = await requestOf(FLOUR)

    await set(FLOUR, { supervisorEmail: email })

    const [entry] = await database
      .insert(supervisorListPeople)
      .values({
        groupId: groupId!,
        email,
        name: "Dr. Nana Adjei",
        title: "Lecturer",
        addedBy: await idOf(ABENA),
      })
      .returning()

    expect((await only(FLOUR, AKUA)).asks).toEqual({
      title: false,
      isOnStaff: false,
    })
    expect(await confirm(FLOUR, AKUA)).toMatchObject({ status: "confirmed" })

    // Removed from it, they are asked for again.
    await set(FLOUR, { status: "waiting", decidedBy: null, decidedAt: null })
    await database
      .update(supervisorListPeople)
      .set({ removedAt: new Date(), removedBy: await idOf(AMA) })
      .where(
        and(
          eq(supervisorListPeople.id, entry!.id),
          eq(supervisorListPeople.email, email)
        )
      )
    expect((await only(FLOUR, AKUA)).asks).toEqual({
      title: true,
      isOnStaff: true,
    })
    await expect(confirm(FLOUR, AKUA)).rejects.toMatchObject({
      message: "Confirm that this person is on the department's staff.",
    })
  })
})

describe("the decided requests", () => {
  it("say who decided, or nobody when the list did, with the reason of a refusal", async () => {
    await confirm(FLOUR, AKUA, { title: "Senior Lecturer (Course PM)" })
    await decideRequest({
      ctx: as(await idOf(AMA)),
      input: {
        requestId: (await requestOf(SLICER)).id,
        decision: "refuse",
        reason: "Not an engineer",
      },
    })

    expect(await boxes(AKUA)).toEqual({
      forImhogen: [],
      forContact: [],
      decided: [FLOUR, KINETICS, ...LISTED, COOPERATIVES],
      count: 0,
    })
    expect((await list(AMA)).decided).toMatchObject([
      {
        project: { code: SLICER },
        reason: "Not an engineer",
        decidedBy: "Ama Owusu",
      },
      {
        project: { code: FLOUR },
        reason: undefined,
        decidedBy: "Prof. Akua Sarpong",
      },
      ...[KINETICS, WORKSHOP, ...LISTED].map((code) => ({
        project: { code },
        decidedBy: undefined,
      })),
      { project: { code: COOPERATIVES }, decidedBy: "Ama Owusu" },
    ])
  })

  it("are the latest 20, and none that was withdrawn", async () => {
    const layout = await requestOf(LAYOUT)
    const ama = await idOf(AMA)

    await database.insert(supervisorRequests).values(
      Array.from({ length: 22 }, (_, index) => ({
        projectId: layout.projectId,
        teamKind: "independent" as const,
        supervisorName: `Supervisor ${index}`,
        supervisorEmail: `s${index}@x.example`,
        askedBy: layout.askedBy,
        // The newest one of all was withdrawn.
        ...(index === 21
          ? { status: "withdrawn" as const }
          : { status: "refused" as const, reason: "No" }),
        decidedBy: ama,
        decidedAt: new Date(Date.UTC(2030, 0, index + 1)),
      }))
    )

    const { decided } = await list(AMA)

    expect(decided).toHaveLength(20)
    expect(decided[0]!.supervisor.name).toBe("Supervisor 20")
    expect(decided.at(-1)!.supervisor.name).toBe("Supervisor 1")
  })
})
