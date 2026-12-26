import { createFakeTransport, type FakeTransport } from "@imhogen/engine/email"
import type { TransactionContext } from "@imhogen/engine/context"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  emailLog,
  notifications,
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorListPeople,
  supervisorLog,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { type QueuedEmail } from "@/server/email/queued-email"

import { addToList } from "./add-to-list"
import { askForSupervisor } from "./ask-for-supervisor"
import {
  isConfirmedSupervisor,
  recheckSupervisor,
} from "./confirmed-supervisor"
import { decideRequest } from "./decide-request"
import { isStudent } from "./is-student"
import { moveRequestToImhogen } from "./move-request"
import { rerouteRequests } from "./reroute-requests"
import { settleRequests } from "./settle-requests"
import { withdrawRequest } from "./withdraw-request"

const database = createTestDatabase()

const STUDENT =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const DECIDED = "This request was already decided."

const ON_TEAM = "You are on this team, so someone else confirms its supervisor."

const EFUA = { name: "Dr. Efua Quaye", email: "efua.quaye@university.example" }

const OFORI = { name: "Ing. Kwabena Ofori", email: "k.ofori@drytech.example" }

let transport: FakeTransport

let kwaku: string

let esi: string

let ama: string

let akua: string

// A second department contact, and one of an association.
let yaw: string

let kofi: string

let mechanical: string

let association: string

type Details = { persona: "student" | "lecturer"; phone: string }

async function addPerson(
  name: string,
  email: string,
  details?: Details,
  emailVerified = true
) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified })
    .returning()

  if (details) {
    await database.insert(personProfiles).values({
      ...details,
      personId: person!.id,
      university: "KNUST",
      department: "Mechanical",
    })
  }

  return person!.id
}

async function addProject(
  name: string,
  ...team: [personId: string, role: Role][]
) {
  const [project] = await database
    .insert(projects)
    .values({ name, requestId: name, serviceTrack: "AC-PD" })
    .returning()

  await join(project!.id, ...team)

  return project!.id
}

async function join(projectId: string, ...team: [string, Role][]) {
  for (const [personId, role] of team) {
    await database
      .insert(personProjectRoles)
      .values({ projectId, personId, role })
  }
}

async function addContact(groupId: string, email: string) {
  await database.insert(supervisorContacts).values({
    groupId,
    email,
    name: `Contact ${email}`,
    position: "department_contact",
    howChecked: "Called the department office",
    addedBy: ama,
  })
}

const removeContact = (groupId: string, email: string) =>
  database
    .update(supervisorContacts)
    .set({ removedBy: ama, removedAt: new Date() })
    .where(
      and(
        eq(supervisorContacts.groupId, groupId),
        eq(supervisorContacts.email, email),
        isNull(supervisorContacts.removedAt)
      )
    )

// Runs one of the functions that work inside their caller's transaction.
const inside = <T>(
  actor: string,
  run: (ctx: TransactionContext) => Promise<T>
) => database.transaction((transaction) => run({ transaction, actor }))

const list = (groupId: string, actor: string, person = EFUA) =>
  inside(actor, (ctx) =>
    addToList({ ctx, input: { ...person, groupId, title: "Senior Lecturer" } })
  )

const listOf = (groupId: string) =>
  database
    .select()
    .from(supervisorListPeople)
    .where(eq(supervisorListPeople.groupId, groupId))

const as = (actor: string) => ({ database, actor, transport })

const ask = (
  projectId: string,
  {
    actor = kwaku,
    ...input
  }: Partial<Parameters<typeof askForSupervisor>[0]["input"]> & {
    actor?: string
  } = {}
) =>
  askForSupervisor({
    ctx: as(actor),
    input: {
      ...EFUA,
      projectId,
      teamKind: "university_course",
      groupId: mechanical,
      ...input,
    },
  })

const confirm = (
  requestId: string,
  actor = akua,
  more: { title?: string; isOnStaff?: boolean } = { title: "Senior Lecturer" }
) =>
  decideRequest({
    ctx: as(actor),
    input: { requestId, decision: "confirm", ...more },
  })

const refuse = (requestId: string, reason: string, actor = akua) =>
  decideRequest({
    ctx: as(actor),
    input: { requestId, decision: "refuse", reason },
  })

async function requestOf(id: string) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, id))

  return request!
}

const actionsOf = async (requestId: string) => {
  const lines = await database
    .select()
    .from(supervisorLog)
    .where(eq(supervisorLog.requestId, requestId))
    .orderBy(asc(supervisorLog.createdAt))

  return lines
}

const bellOf = (personId: string) =>
  database
    .select({
      kind: notifications.kind,
      title: notifications.title,
      text: notifications.text,
      path: notifications.path,
    })
    .from(notifications)
    .where(eq(notifications.personId, personId))
    .orderBy(asc(notifications.createdAt))

const sent = () => transport.sent.map(({ to, subject }) => [to, subject])

// Forgets what was told so far.
async function quiet() {
  transport.sent.length = 0
  await database.pool.query("TRUNCATE notifications")
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport = createFakeTransport()

  const student = (phone: string): Details => ({ persona: "student", phone })
  const lecturer = (phone: string): Details => ({ persona: "lecturer", phone })

  ama = await addPerson("Ama Owusu", "ops@imhogen.example")
  await database
    .insert(personCompanyRoles)
    .values({ personId: ama, role: "IMHOGEN" })

  kwaku = await addPerson(
    "Kwaku Boateng",
    "student.lead@university.example",
    student("+233241234567")
  )
  esi = await addPerson(
    "Esi Mansah",
    "design.lead@university.example",
    student("+233201234567")
  )
  await addPerson(
    "Yaw Frimpong",
    "analysis.eng@university.example",
    student("+233261234567")
  )
  await addPerson(
    "Abena Darkoa",
    "cad.specialist@university.example",
    student("+233271234567")
  )
  akua = await addPerson(
    "Prof. Akua Sarpong",
    "department.contact@university.example",
    lecturer("+233541234567")
  )
  yaw = await addPerson(
    "Dr. Yaw Mensah",
    "second.contact@university.example",
    lecturer("+233561234567")
  )
  kofi = await addPerson(
    "Kofi Asante",
    "association.contact@university.example",
    student("+233551234567")
  )

  const groups = await database
    .insert(supervisorGroups)
    .values([
      {
        kind: "department",
        university: "KNUST",
        department: "Mechanical",
        emailDomains: ["university.example"],
        createdBy: ama,
      },
      {
        kind: "association",
        name: "MechEng Student Assoc.",
        createdBy: ama,
      },
    ])
    .returning()

  mechanical = groups[0]!.id
  association = groups[1]!.id
  await addContact(mechanical, "department.contact@university.example")
  await addContact(association, "association.contact@university.example")
})

afterAll(async () => {
  await database.pool.end()
})

describe("the student rule", () => {
  const NEW = "new.person@elsewhere.example"

  it("allows the sheet's supervisor, who is on none of the students' records", async () => {
    await addPerson(
      "Dr. K. Mensah-Bonsu",
      "supervisor.cl3@university.example",
      {
        persona: "lecturer",
        phone: "+233501234567",
      }
    )

    expect(
      await isStudent(database, {
        email: "supervisor.cl3@university.example",
        phone: "+233 50 123 4567",
      })
    ).toBe(false)
  })

  it.each([
    ["a student's email in other letters", "Student.Lead@university.example"],
    ["a student's email with a tag", "student.lead+sup@university.example"],
  ])("refuses %s", async (_name, email) => {
    expect(await isStudent(database, { email })).toBe(true)
  })

  it("compares with an account whose own email has a tag", async () => {
    await addPerson("Tagged", "tagged+me@x.example", {
      persona: "student",
      phone: "+233591234567",
    })

    expect(await isStudent(database, { email: "tagged@x.example" })).toBe(true)
  })

  it("refuses a new email with a student's phone, written another way", async () => {
    expect(
      await isStudent(database, { email: NEW, phone: "00233 24 123 4567" })
    ).toBe(true)
  })

  it("refuses a student's phone in the supervisor's own profile", async () => {
    await addPerson("New Person", NEW, {
      persona: "lecturer",
      phone: "+233241234567",
    })

    expect(
      await isStudent(database, { email: NEW, phone: "+233501234567" })
    ).toBe(true)
  })

  it.each(["PL", "DE", "AN", "CA", "TE"] as const)(
    "refuses an account with the role %s on another project",
    async (role) => {
      const person = await addPerson("New Person", NEW, {
        persona: "lecturer",
        phone: "+233501234567",
      })

      const supervisor = { email: NEW, phone: "+233 50 123 4567" }

      expect(await isStudent(database, supervisor)).toBe(false)
      await addProject("Another", [person, role])
      expect(await isStudent(database, supervisor)).toBe(true)
    }
  )

  it.each(["SUP", "Observer"] as const)(
    "allows an account with the role %s",
    async (role) => {
      const person = await addPerson("New Person", NEW)

      await addProject("Another", [person, role])
      expect(await isStudent(database, { email: NEW })).toBe(false)
    }
  )

  it("checks the account the caller names, whatever the email", async () => {
    expect(await isStudent(database, { email: NEW, personId: esi })).toBe(true)
    expect(await isStudent(database, { email: NEW, personId: akua })).toBe(
      false
    )
  })

  it("counts students invited to the team who have no account", async () => {
    const invitedStudents = {
      emails: ["Invited@x.example"],
      phones: ["+233 59 123 4567"],
    }

    const is = (email: string, phone?: string) =>
      isStudent(database, { email, phone, invitedStudents })

    expect(await is("invited+1@x.example")).toBe(true)
    expect(await is(NEW, "00233591234567")).toBe(true)
    expect(await is(NEW, "+233501234567")).toBe(false)
  })
})

describe("asking for a supervisor", () => {
  it("refuses a student and saves nothing, not even the end of the earlier request", async () => {
    const project = await addProject("Peeler", [kwaku, "PL"])
    const earlier = await ask(project)

    await quiet()
    await expect(
      ask(project, { email: "Design.Lead@university.example" })
    ).rejects.toMatchObject({ code: "INVALID_INPUT", message: STUDENT })

    expect(await database.select().from(supervisorRequests)).toEqual([earlier])
    expect(await actionsOf(earlier.id)).toHaveLength(1)
    expect(sent()).toEqual([])
  })

  it("confirms someone on the group's list at once, and tells nobody", async () => {
    await list(mechanical, akua)

    const project = await addProject("Peeler", [kwaku, "PL"])

    const request = await ask(project, {
      email: "Efua.Quaye@university.example",
      phone: "+233 (0)50 123 4567",
    })

    expect(request).toMatchObject({
      status: "confirmed",
      decidedBy: systemActor,
      waitsFor: null,
      supervisorEmail: EFUA.email,
      supervisorPhone: "+233501234567",
      askedBy: kwaku,
      remindersSent: 0,
    })
    expect(await database.select().from(notifications)).toEqual([])
    expect(await database.select().from(emailLog)).toEqual([])
    expect(sent()).toEqual([])
    expect(await actionsOf(request.id)).toMatchObject([
      {
        action: "request_asked",
        actorId: kwaku,
        groupId: mechanical,
        newValue: { status: "confirmed" },
      },
    ])
  })

  it("waits for the contact, and tells them", async () => {
    const project = await addProject("Peeler", [kwaku, "PL"])
    const request = await ask(project)

    expect(request).toMatchObject({
      status: "waiting",
      waitsFor: "contact",
      imhogenReason: null,
      movedAt: null,
    })
    expect(await bellOf(akua)).toEqual([
      {
        kind: "supervisor_to_confirm",
        title: "Confirm a supervisor for Peeler",
        text: null,
        path: "/supervisors",
      },
    ])
    expect(sent()).toEqual([
      [
        "department.contact@university.example",
        "Confirm a supervisor for Peeler",
      ],
    ])
    expect(await bellOf(ama)).toEqual([])
  })

  it("counts a contact with no account, who gets only the email", async () => {
    await removeContact(mechanical, "department.contact@university.example")
    await addContact(mechanical, "newcomer@university.example")

    const request = await ask(await addProject("Peeler", [kwaku, "PL"]))

    expect(request.waitsFor).toBe("contact")
    expect(sent()).toEqual([
      ["newcomer@university.example", "Confirm a supervisor for Peeler"],
    ])
    expect(await database.select().from(notifications)).toEqual([])
  })

  it("goes to IMHOGEN for an independent team, with the reason", async () => {
    const request = await ask(await addProject("Slicer", [esi, "PL"]), {
      actor: esi,
      teamKind: "independent",
      groupId: null,
    })

    expect(request).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "independent_team",
      movedAt: request.askedAt,
    })
    expect(await bellOf(ama)).toMatchObject([
      {
        title: "Confirm a supervisor for Slicer",
        text: "Independent team",
        path: "/supervisors",
      },
    ])
    expect(transport.sent).toMatchObject([
      {
        to: "ops@imhogen.example",
        subject: "Confirm a supervisor for Slicer",
        text: expect.stringContaining("Independent team"),
      },
    ])
  })

  it("goes to IMHOGEN when there is no group, or it has no contact", async () => {
    expect(
      await ask(await addProject("One", [kwaku, "PL"]), { groupId: null })
    ).toMatchObject({ waitsFor: "imhogen", imhogenReason: "no_contact" })

    await removeContact(mechanical, "department.contact@university.example")

    expect(await ask(await addProject("Two", [kwaku, "PL"]))).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_contact",
    })
  })

  it("goes to IMHOGEN when every contact is on the team or is the supervisor", async () => {
    const dryer = await addProject("Dryer", [kofi, "PL"])

    expect(
      await ask(dryer, {
        ...OFORI,
        actor: kofi,
        teamKind: "student_association",
        groupId: association,
      })
    ).toMatchObject({ waitsFor: "imhogen", imhogenReason: "contact_on_team" })

    const peeler = await addProject("Peeler", [kwaku, "PL"])

    const themselves = {
      name: "Prof. Akua Sarpong",
      email: "department.contact@university.example",
    }

    expect(await ask(peeler, themselves)).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "contact_on_team",
    })

    // One other contact is enough, and only that one is told.
    await addContact(mechanical, "second.contact@university.example")
    await quiet()
    expect(await ask(peeler, themselves)).toMatchObject({ waitsFor: "contact" })
    expect(sent()).toEqual([
      ["second.contact@university.example", "Confirm a supervisor for Peeler"],
    ])
  })

  it("does not confirm someone a contact listed for that contact's own team", async () => {
    await list(association, kofi, OFORI)

    const input = {
      ...OFORI,
      teamKind: "student_association",
      groupId: association,
    } as const

    expect(
      await ask(await addProject("Own", [esi, "PL"], [kofi, "DE"]), input)
    ).toMatchObject({ status: "waiting", imhogenReason: "contact_on_team" })
    // Another team of the association gets the same person at once.
    expect(
      await ask(await addProject("Other", [esi, "PL"]), input)
    ).toMatchObject({ status: "confirmed" })
  })

  it("does not confirm someone who put themselves on the list", async () => {
    await list(mechanical, akua, {
      name: "Prof. Akua Sarpong",
      email: "department.contact@university.example",
    })

    expect(
      await ask(await addProject("Peeler", [kwaku, "PL"]), {
        name: "Prof. Akua Sarpong",
        email: "department.contact@university.example",
      })
    ).toMatchObject({ status: "waiting", imhogenReason: "contact_on_team" })
  })

  it("does not use the list of another group, or a removed entry", async () => {
    await list(association, ama)
    await list(mechanical, ama)
    await database
      .update(supervisorListPeople)
      .set({ removedBy: ama, removedAt: new Date() })
      .where(eq(supervisorListPeople.groupId, mechanical))

    expect(await ask(await addProject("Peeler", [kwaku, "PL"]))).toMatchObject({
      status: "waiting",
    })
  })

  it("ends the project's earlier request as withdrawn", async () => {
    const project = await addProject("Peeler", [kwaku, "PL"])
    const first = await ask(project)
    const second = await ask(project, OFORI)

    expect(await requestOf(first.id)).toMatchObject({ status: "withdrawn" })
    expect(second.status).toBe("waiting")
    expect((await actionsOf(first.id)).map(({ action }) => action)).toEqual([
      "request_asked",
      "request_withdrawn",
    ])

    await list(mechanical, akua)

    const third = await ask(project)

    await ask(project, OFORI)
    expect(third.status).toBe("confirmed")
    expect(await requestOf(third.id)).toMatchObject({ status: "withdrawn" })
  })

  it("leaves one open request when two are asked at once", async () => {
    const project = await addProject("Peeler", [kwaku, "PL"])

    await Promise.all([ask(project), ask(project, OFORI)])

    const requests = await database.select().from(supervisorRequests)

    expect(requests.map(({ status }) => status).toSorted()).toEqual([
      "waiting",
      "withdrawn",
    ])
  })

  it.each([
    [{ name: "Ab" }, "Enter the supervisor's full name."],
    [{ email: "efua" }, "Enter a full email address."],
    [
      { phone: "050 123 4567" },
      "Enter the number with its country code, such as +233 24 123 4567.",
    ],
  ])("refuses %o", async (input, message) => {
    const project = await addProject("Peeler", [kwaku, "PL"])

    await expect(ask(project, input)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message,
    })
  })

  it("refuses the group of another kind of team", async () => {
    const project = await addProject("Peeler", [kwaku, "PL"])

    for (const input of [
      { groupId: association },
      { teamKind: "independent" },
      { teamKind: "student_association" },
    ] as const) {
      await expect(ask(project, input)).rejects.toMatchObject({
        code: "INVALID_INPUT",
      })
    }
  })

  it("keeps the request when its email cannot be sent", async () => {
    transport.send = async () => {
      throw new Error("The provider is down")
    }

    const request = await ask(await addProject("Peeler", [kwaku, "PL"]))

    expect((await requestOf(request.id)).status).toBe("waiting")
    expect(await database.select().from(emailLog)).toMatchObject([
      { status: "failed" },
    ])
  })
})

describe("deciding a request", () => {
  let project: string

  let requestId: string

  beforeEach(async () => {
    project = await addProject("Peeler", [kwaku, "PL"], [esi, "DE"])
    requestId = (await ask(project)).id
    await quiet()
  })

  it("a contact confirms: the supervisor joins the list and the student is told", async () => {
    expect(await confirm(requestId)).toMatchObject({
      status: "confirmed",
      decidedBy: akua,
      reason: null,
    })
    expect(await listOf(mechanical)).toMatchObject([
      { ...EFUA, title: "Senior Lecturer", addedBy: akua, removedAt: null },
    ])
    expect(await bellOf(kwaku)).toEqual([
      {
        kind: "supervisor_decided",
        title: "Dr. Efua Quaye is confirmed for Peeler",
        text: null,
        path: `/projects/${project}/team`,
      },
    ])
    expect(sent()).toEqual([
      [
        "student.lead@university.example",
        "Dr. Efua Quaye is confirmed for Peeler",
      ],
    ])

    const lines = await actionsOf(requestId)

    expect(lines).toMatchObject([
      { action: "request_asked" },
      {
        action: "request_confirmed",
        actorId: akua,
        oldValue: { status: "waiting" },
        newValue: { status: "confirmed" },
      },
    ])
    expect(
      await database
        .select()
        .from(supervisorLog)
        .where(eq(supervisorLog.action, "list_person_added"))
    ).toMatchObject([{ groupId: mechanical, actorId: akua }])
  })

  it("tells the leader of now, not the student who asked", async () => {
    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.role, "PL"))
    await join(project, [esi, "PL"])
    await confirm(requestId)

    const title = "Dr. Efua Quaye is confirmed for Peeler"

    expect(await bellOf(kwaku)).toEqual([])
    expect(await bellOf(esi)).toMatchObject([{ title }])
    expect(sent()).toEqual([["design.lead@university.example", title]])
  })

  it("a contact refuses, with a reason the student gets", async () => {
    for (const reason of ["", "   "]) {
      await expect(refuse(requestId, reason)).rejects.toMatchObject({
        message: "Say why, so the team knows what to do.",
      })
    }

    await expect(refuse(requestId, "a".repeat(501))).rejects.toMatchObject({
      message: "Use at most 500 characters.",
    })

    await refuse(requestId, " Not in this department ")

    expect(await requestOf(requestId)).toMatchObject({
      status: "refused",
      reason: "Not in this department",
    })
    expect(await bellOf(kwaku)).toMatchObject([
      {
        title: "Dr. Efua Quaye was not confirmed for Peeler",
        text: "Not in this department",
      },
    ])
    expect(transport.sent).toMatchObject([
      { text: expect.stringContaining("Not in this department") },
    ])
    expect(await listOf(mechanical)).toEqual([])
  })

  it("IMHOGEN confirms, and nobody joins the list", async () => {
    await confirm(requestId, ama, {})

    expect(await requestOf(requestId)).toMatchObject({
      status: "confirmed",
      decidedBy: ama,
    })
    expect(await listOf(mechanical)).toEqual([])
  })

  it("needs a title from a contact, and saves nothing without one", async () => {
    await expect(confirm(requestId, akua, {})).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: "Enter their title.",
    })
    expect((await requestOf(requestId)).status).toBe("waiting")
  })

  it("needs a yes that they are on the department's staff when the email is not the university's", async () => {
    const other = await ask(project, OFORI)

    await expect(confirm(other.id)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: "Confirm that this person is on the department's staff.",
    })
    expect(
      await confirm(other.id, akua, { title: "Engineer", isOnStaff: true })
    ).toMatchObject({ status: "confirmed" })
  })

  it("asks an association for no such yes", async () => {
    await addContact(association, "second.contact@university.example")

    const { id } = await ask(project, {
      ...OFORI,
      teamKind: "student_association",
      groupId: association,
    })

    expect(await confirm(id, yaw)).toMatchObject({ status: "confirmed" })
  })

  it("runs the student rule again, but a student can still be refused", async () => {
    await addPerson("Efua", EFUA.email, {
      persona: "student",
      phone: "+233501234567",
    })

    for (const decider of [akua, ama]) {
      await expect(confirm(requestId, decider)).rejects.toMatchObject({
        message: STUDENT,
      })
    }

    expect(await refuse(requestId, "A student")).toMatchObject({
      status: "refused",
    })
  })

  it("nobody on the team decides, contact or staff", async () => {
    await addContact(mechanical, "second.contact@university.example")
    await join(project, [akua, "Observer"], [ama, "Observer"])

    for (const decider of [akua, ama]) {
      await expect(confirm(requestId, decider)).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: ON_TEAM,
      })
      await expect(refuse(requestId, "No", decider)).rejects.toMatchObject({
        message: ON_TEAM,
      })
    }

    expect((await requestOf(requestId)).status).toBe("waiting")
  })

  it("nobody decides for themselves", async () => {
    await addContact(mechanical, "second.contact@university.example")

    const { id } = await ask(project, {
      name: "Prof. Akua Sarpong",
      email: "department.contact+sup@university.example",
    })

    await expect(confirm(id)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "You cannot confirm yourself.",
    })
    expect(await confirm(id, yaw)).toMatchObject({ status: "confirmed" })

    const own = await ask(project, {
      name: "Ama Owusu",
      email: "ops@imhogen.example",
    })

    await expect(confirm(own.id, ama)).rejects.toMatchObject({
      message: "You cannot confirm yourself.",
    })
  })

  it("everyone else sees Page not found", async () => {
    const lecturer = await addPerson("Dr. Other", "other@university.example")

    const unconfirmed = await addPerson(
      "Not proven",
      "third.contact@university.example",
      undefined,
      false
    )

    await addContact(mechanical, "third.contact@university.example")
    await addContact(mechanical, "second.contact@university.example")
    await removeContact(mechanical, "second.contact@university.example")

    for (const [who, decider] of [
      ["a student of the team", kwaku],
      ["a lecturer", lecturer],
      ["another group's contact", kofi],
      ["a removed contact", yaw],
      ["an account whose email is not confirmed", unconfirmed],
    ] as const) {
      await expect(confirm(requestId, decider), who).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Page not found",
      })
    }

    for (const id of ["nothing", mechanical]) {
      await expect(confirm(id)).rejects.toMatchObject({ code: "NOT_FOUND" })
    }
  })

  it("a contact no longer decides what went to IMHOGEN", async () => {
    await moveRequestToImhogen({
      ctx: as(systemActor),
      input: { requestId, reason: "no_answer" },
    })

    await expect(confirm(requestId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    expect(await confirm(requestId, ama, {})).toMatchObject({
      status: "confirmed",
    })
  })

  it("of two decisions at once, saves one and tells the other", async () => {
    const results = await Promise.allSettled([
      confirm(requestId),
      refuse(requestId, "Not known here", ama),
    ])

    expect(results.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { code: "INVALID_STATE", message: DECIDED },
    })
    expect(await actionsOf(requestId)).toHaveLength(2)
    expect(transport.sent).toHaveLength(1)
  })

  it("confirms another team's waiting request for the same person, and tells its student", async () => {
    const other = await ask(await addProject("Flour line", [esi, "PL"]), {
      actor: esi,
    })

    const someoneElse = await ask(await addProject("Slicer", [esi, "PL"]), {
      ...OFORI,
      actor: esi,
    })

    await quiet()
    await confirm(requestId)

    expect(await requestOf(other.id)).toMatchObject({
      status: "confirmed",
      decidedBy: systemActor,
    })
    expect((await requestOf(someoneElse.id)).status).toBe("waiting")
    expect(await bellOf(esi)).toMatchObject([
      { title: "Dr. Efua Quaye is confirmed for Flour line" },
    ])
    expect(sent()).toEqual([
      [
        "student.lead@university.example",
        "Dr. Efua Quaye is confirmed for Peeler",
      ],
      [
        "design.lead@university.example",
        "Dr. Efua Quaye is confirmed for Flour line",
      ],
    ])
  })

  it("does not settle a request of a team the contact is on", async () => {
    const own = await ask(
      await addProject("Own", [esi, "PL"], [akua, "Observer"]),
      { actor: esi }
    )

    await confirm(requestId)

    expect((await requestOf(own.id)).status).toBe("waiting")
  })

  it("confirms someone listed by a contact on the team, and keeps one entry", async () => {
    await addContact(mechanical, "second.contact@university.example")
    await list(mechanical, akua)
    await join(project, [akua, "Observer"])

    const { id, status } = await ask(project)

    expect(status).toBe("waiting")

    const before = await listOf(mechanical)

    expect(await confirm(id, yaw)).toMatchObject({ status: "confirmed" })
    expect(await listOf(mechanical)).toEqual(before)
    expect(before).toHaveLength(1)
  })
})

describe("the other changes to a request", () => {
  let project: string

  beforeEach(async () => {
    project = await addProject("Peeler", [kwaku, "PL"])
  })

  it("withdraws a waiting or confirmed one, once", async () => {
    const withdraw = (requestId: string) =>
      withdrawRequest({ ctx: as(kwaku), input: { requestId } })

    const waiting = await ask(project)

    expect(await withdraw(waiting.id)).toMatchObject({ status: "withdrawn" })
    await expect(withdraw(waiting.id)).rejects.toMatchObject({
      message: DECIDED,
    })
    await expect(confirm(waiting.id)).rejects.toMatchObject({
      message: DECIDED,
    })

    const confirmed = await ask(project)

    await confirm(confirmed.id)
    expect(await withdraw(confirmed.id)).toMatchObject({
      status: "withdrawn",
      decidedBy: akua,
    })
  })

  it("moves one to IMHOGEN once, and tells the staff once", async () => {
    const { id: requestId } = await ask(project)
    const now = new Date("2027-01-11T09:00:00Z")

    const move = () =>
      moveRequestToImhogen({
        ctx: as(systemActor),
        input: { requestId, reason: "no_answer" },
        now,
      })

    await quiet()
    expect(await move()).toBe(true)
    expect(await move()).toBe(false)

    expect(await requestOf(requestId)).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_answer",
      movedAt: now,
    })
    expect(await bellOf(ama)).toMatchObject([
      { text: "No answer in 5 working days" },
    ])
    expect(sent()).toEqual([
      ["ops@imhogen.example", "Confirm a supervisor for Peeler"],
    ])
    expect((await actionsOf(requestId)).at(-1)).toMatchObject({
      action: "request_moved",
      reason: "No answer in 5 working days",
      oldValue: { waitsFor: "contact" },
      newValue: { waitsFor: "imhogen" },
    })
  })

  const reroute = () =>
    inside<QueuedEmail[]>(ama, (ctx) =>
      rerouteRequests({ ctx, input: { groupId: mechanical } })
    )

  it("sends a group's requests to IMHOGEN when its last contact is removed, and never back", async () => {
    const { id } = await ask(project)

    expect(await reroute()).toEqual([])
    expect((await requestOf(id)).waitsFor).toBe("contact")

    await removeContact(mechanical, "department.contact@university.example")

    expect(await reroute()).toMatchObject([{ to: "ops@imhogen.example" }])
    expect(await requestOf(id)).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_contact",
    })

    await addContact(mechanical, "department.contact@university.example")

    expect(await reroute()).toEqual([])
    expect((await requestOf(id)).waitsFor).toBe("imhogen")
  })

  it("sends one to IMHOGEN when the only contact left is on the team", async () => {
    await addContact(mechanical, "second.contact@university.example")
    await join(project, [yaw, "Observer"])

    const { id } = await ask(project)

    await removeContact(mechanical, "department.contact@university.example")
    await reroute()

    expect(await requestOf(id)).toMatchObject({
      imhogenReason: "contact_on_team",
    })
  })

  it("settles nothing for someone who became a student since", async () => {
    const { id } = await ask(project)

    await addProject("Another", [await addPerson("Efua", EFUA.email), "TE"])
    await list(mechanical, ama)

    expect(
      await inside(ama, (ctx) =>
        settleRequests({
          ctx,
          input: { groupId: mechanical, email: EFUA.email },
        })
      )
    ).toEqual([])
    expect((await requestOf(id)).status).toBe("waiting")
  })
})

describe("the project's confirmed supervisor", () => {
  let project: string

  let efua: string

  let requestId: string

  const isSupervisor = (personId = efua) =>
    isConfirmedSupervisor(database, { projectId: project, personId })

  const recheck = () =>
    recheckSupervisor({
      ctx: { database, transport },
      input: { projectId: project },
    })

  beforeEach(async () => {
    project = await addProject("Peeler", [kwaku, "PL"])
    efua = await addPerson("Dr. Efua Quaye", EFUA.email, {
      persona: "lecturer",
      phone: "+233501234567",
    })
    requestId = (await ask(project)).id
  })

  it("is only the person confirmed, by their own confirmed email", async () => {
    expect(await isSupervisor()).toBe(false)

    await confirm(requestId)

    expect(await isSupervisor()).toBe(true)
    expect(await isSupervisor(akua)).toBe(false)

    await database
      .update(people)
      .set({ emailVerified: false })
      .where(eq(people.id, efua))

    expect(await isSupervisor()).toBe(false)
  })

  it("is nobody once they hold a student role, and the check refuses the request", async () => {
    await confirm(requestId)
    await quiet()

    expect(await recheck()).toBe(false)

    await addProject("Another", [efua, "DE"])

    // Before the check has run.
    expect((await requestOf(requestId)).status).toBe("confirmed")
    expect(await isSupervisor()).toBe(false)

    expect(await recheck()).toBe(true)
    expect(await recheck()).toBe(false)
    expect(await requestOf(requestId)).toMatchObject({
      status: "refused",
      decidedBy: systemActor,
      reason: STUDENT,
    })

    const title = "Dr. Efua Quaye was not confirmed for Peeler"

    expect(await bellOf(kwaku)).toMatchObject([
      { title, text: STUDENT, path: `/projects/${project}/team` },
    ])
    expect(await bellOf(ama)).toMatchObject([
      { title, text: STUDENT, path: "/supervisors" },
    ])
    expect(sent()).toEqual([
      ["student.lead@university.example", title],
      ["ops@imhogen.example", title],
    ])
  })
})
