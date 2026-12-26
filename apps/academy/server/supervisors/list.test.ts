import { createFakeTransport, type FakeTransport } from "@imhogen/engine/email"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq, isNotNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorListPeople,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"
import type { TeamKind } from "@/db/supervisor-lists"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { ListPersonFields } from "@/lib/supervisor-fields"

import { askForSupervisor } from "./ask-for-supervisor"
import { addContact, removeContact } from "./change-contacts"
import { addListPerson, removeListPerson } from "./change-list"
import { listPeopleOf } from "./read-list"
import { addGroup } from "./save-group"

const database = createTestDatabase()

const NOT_FOUND = { code: "NOT_FOUND", message: "Page not found" }

const STUDENT = {
  message:
    "This person cannot supervise. Their email, phone or account matches a student in Academy.",
}

const AKUA = "department.contact@university.example"

const KOFI = "association.contact@university.example"

const EFUA = {
  name: "Dr. Efua Quaye",
  email: "efua.quaye@university.example",
  title: "Lecturer",
}

let transport: FakeTransport

let ama: string

let akua: string

let kofi: string

let kwaku: string

let abena: string

let mechanical: string

let association: string

const as = (actor: string) => ({ database, actor, transport })

async function addPerson(
  name: string,
  email: string,
  details?: { persona: "student" | "lecturer"; phone: string }
) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified: true })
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

const add = (
  person: Partial<ListPersonFields> = {},
  actor = akua,
  groupId = mechanical
) => addListPerson({ ctx: as(actor), input: { ...EFUA, ...person, groupId } })

const remove = (listPersonId: string, actor = akua) =>
  removeListPerson({ ctx: as(actor), input: { listPersonId } })

const read = (search = "", actor = akua, groupId = mechanical) =>
  listPeopleOf({ ctx: as(actor), input: { groupId, search } })

const rowsOf = (groupId = mechanical) =>
  database
    .select()
    .from(supervisorListPeople)
    .where(eq(supervisorListPeople.groupId, groupId))
    .orderBy(asc(supervisorListPeople.addedAt))

const listLines = async () =>
  (
    await database
      .select()
      .from(supervisorLog)
      .orderBy(asc(supervisorLog.createdAt))
  ).filter(({ action }) => action.startsWith("list_person"))

// A team that waits for Efua, led by `lead`.
async function ask(
  lead: string,
  requestId: string,
  teamKind: TeamKind = "university_course",
  groupId = mechanical
) {
  const [project] = await database
    .insert(projects)
    .values({ name: requestId, requestId, serviceTrack: "AC-PR-B" })
    .returning()

  await database
    .insert(personProjectRoles)
    .values({ projectId: project!.id, personId: lead, role: "PL" })

  return askForSupervisor({
    ctx: as(lead),
    input: { ...EFUA, projectId: project!.id, teamKind, groupId },
  })
}

async function requestOf(id: string) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, id))

  return request
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport = createFakeTransport()

  ama = await addPerson("Ama Owusu", "ops@imhogen.example")
  await database
    .insert(personCompanyRoles)
    .values({ personId: ama, role: "IMHOGEN" })
  akua = await addPerson("Prof. Akua Sarpong", AKUA, {
    persona: "lecturer",
    phone: "+233541234567",
  })
  kofi = await addPerson("Kofi Asante", KOFI, {
    persona: "student",
    phone: "+233551234567",
  })
  kwaku = await addPerson("Kwaku Boateng", "student.lead@university.example", {
    persona: "student",
    phone: "+233241234567",
  })
  abena = await addPerson("Abena Darkoa", "cad.specialist@university.example", {
    persona: "student",
    phone: "+233271234567",
  })

  mechanical = (
    await addGroup({
      ctx: as(ama),
      input: {
        kind: "department",
        university: "KNUST",
        department: "Mechanical",
        emailDomains: "university.example",
      },
    })
  ).id
  association = (
    await addGroup({
      ctx: as(ama),
      input: { kind: "association", name: "MechEng Student Assoc." },
    })
  ).id

  await addContact({
    ctx: as(ama),
    input: {
      groupId: mechanical,
      name: "Prof. Akua Sarpong",
      email: AKUA,
      position: "department_contact",
      howChecked: "Called the department office",
    },
  })
  await addContact({
    ctx: as(ama),
    input: {
      groupId: association,
      name: "Kofi Asante",
      email: KOFI,
      position: "association_admin",
      howChecked: "Called the patron",
    },
  })
  transport.sent.length = 0
})

afterAll(async () => {
  await database.pool.end()
})

describe("who may read and change a list", () => {
  it("the group's contacts and IMHOGEN's staff, and to anyone else there is no such page", async () => {
    await add()
    await add({ email: "second@university.example" }, ama)

    const [first] = await rowsOf()

    // A contact of another group, and a student.
    for (const actor of [kofi, kwaku]) {
      for (const refused of [
        () => read("", actor),
        () => add({ email: "friend@university.example" }, actor),
        () => remove(first!.id, actor),
      ]) {
        await expect(refused()).rejects.toMatchObject(NOT_FOUND)
      }
    }

    for (const id of ["not-an-id", "00000000-0000-4000-8000-00000000dead"]) {
      await expect(read("", ama, id)).rejects.toMatchObject(NOT_FOUND)
      await expect(add({}, ama, id)).rejects.toMatchObject(NOT_FOUND)
      await expect(remove(id, ama)).rejects.toMatchObject(NOT_FOUND)
    }

    expect(await read("", ama)).toHaveLength(2)
    expect(await listLines()).toHaveLength(2)
  })

  it("not a contact who was removed", async () => {
    await add()

    const [entry] = await rowsOf()

    const [contact] = await database
      .select()
      .from(supervisorContacts)
      .where(eq(supervisorContacts.email, AKUA))

    await removeContact({ ctx: as(ama), input: { contactId: contact!.id } })

    await expect(read()).rejects.toMatchObject(NOT_FOUND)
    await expect(
      add({ email: "friend@university.example" })
    ).rejects.toMatchObject(NOT_FOUND)
    await expect(remove(entry!.id)).rejects.toMatchObject(NOT_FOUND)
  })
})

describe("the list", () => {
  it("is sorted by name, says who added each, and marks an email of another domain", async () => {
    await add({ name: "dr. yaw mensah", email: "y.mensah@university.example" })
    await add({ name: "Dr. Nana Adjei", email: "n.adjei@mail.example" })
    await add(
      // A longer domain is not the department's.
      { name: "Dr. Abla Tetteh", email: "a.tetteh@st.university.example" },
      ama
    )

    expect(await read()).toMatchObject([
      { name: "Dr. Abla Tetteh", addedBy: "Ama Owusu", isOtherEmail: true },
      {
        name: "Dr. Nana Adjei",
        addedBy: "Prof. Akua Sarpong",
        isOtherEmail: true,
      },
      { name: "dr. yaw mensah", isOtherEmail: false },
    ])
  })

  it("marks no email of an association, which has no domains", async () => {
    await add({ email: "yaa@millworks.example" }, kofi, association)

    expect(await read("", kofi, association)).toMatchObject([
      { isOtherEmail: false },
    ])
  })

  it("narrows by part of a name or an email, and holds only its own group's people", async () => {
    await add()
    await add({ name: "Dr. Nana Adjei", email: "n.adjei@mail.example" })
    await add({ email: "yaa@millworks.example" }, kofi, association)

    const found = async (search: string) =>
      (await read(search)).map(({ name }) => name)

    expect(await found("quay")).toEqual(["Dr. Efua Quaye"])
    expect(await found("MAIL.example")).toEqual(["Dr. Nana Adjei"])
    expect(await found("")).toEqual(["Dr. Efua Quaye", "Dr. Nana Adjei"])
    expect(await found("nobody")).toEqual([])
  })
})

describe("adding someone", () => {
  it("saves them as they are stored, with who added them and a log line", async () => {
    await add({
      email: " Supervisor.CL3@university.example",
      phone: "+233 50 123 4567",
    })
    await add({ phone: "" })

    const saved = {
      email: "supervisor.cl3@university.example",
      phone: "+233501234567",
      title: "Lecturer",
    }

    expect(await rowsOf()).toMatchObject([
      { ...saved, addedBy: akua, removedAt: null },
      { email: EFUA.email, phone: null },
    ])
    expect((await listLines())[0]).toMatchObject({
      action: "list_person_added",
      actorId: akua,
      groupId: mechanical,
      newValue: saved,
    })
  })

  it("confirms the group's request that waits for them, and tells the student who asked", async () => {
    const { id } = await ask(abena, "IGA-2026-002")
    const other = await ask(kofi, "other", "student_association", association)

    transport.sent.length = 0
    await add()

    expect(await requestOf(id)).toMatchObject({
      status: "confirmed",
      decidedBy: systemActor,
    })
    // Another group's list says nothing about this one.
    expect(await requestOf(other.id)).toMatchObject({ status: "waiting" })

    const bell = await database
      .select()
      .from(notifications)
      .where(eq(notifications.personId, abena))

    expect(bell).toMatchObject([{ kind: "supervisor_decided" }])
    expect(bell[0]!.title).toContain("Dr. Efua Quaye")
    expect(transport.sent.map(({ to }) => to)).toEqual([
      "cad.specialist@university.example",
    ])
  })

  it("does not confirm for a team the contact who added them is on", async () => {
    const { id } = await ask(
      kofi,
      "IGA-2026-003",
      "student_association",
      association
    )

    await add({}, kofi, association)
    expect(await requestOf(id)).toMatchObject({ status: "waiting" })
  })

  it("refuses a student by their email or phone, and saves nothing", async () => {
    for (const person of [
      { email: "student.lead@university.example" },
      { email: "student.lead+staff@university.example" },
      { email: "new@university.example", phone: "00233 24 123 4567" },
    ]) {
      await expect(add(person)).rejects.toMatchObject(STUDENT)
      await expect(add(person, ama)).rejects.toMatchObject(STUDENT)
    }

    expect(await rowsOf()).toEqual([])
    expect(await listLines()).toEqual([])
  })

  it("refuses the person's own email, a contact's or IMHOGEN's, but another may add them", async () => {
    const refused = {
      message: "You cannot add yourself. Ask IMHOGEN or another contact.",
    }

    await expect(add({ email: AKUA })).rejects.toMatchObject(refused)
    await expect(
      add({ email: "department.contact+me@university.example" })
    ).rejects.toMatchObject(refused)
    await expect(
      add({ email: "ops@imhogen.example" }, ama)
    ).rejects.toMatchObject(refused)
    // Who is a student too: the first thing to say is that it is their own.
    await expect(add({ email: KOFI }, kofi, association)).rejects.toMatchObject(
      refused
    )

    await add({ email: AKUA }, ama)
    expect(await rowsOf()).toHaveLength(1)
  })

  it("refuses someone on the list already, also when two add them at once", async () => {
    const refused = { message: "This person is already on the list." }

    const both = await Promise.allSettled([add(), add({}, ama)])

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(both.find(({ status }) => status === "rejected")).toMatchObject({
      reason: refused,
    })
    await expect(
      add({ email: EFUA.email.toUpperCase() })
    ).rejects.toMatchObject(refused)
    expect(await rowsOf()).toHaveLength(1)
  })

  it.each([
    [{ name: "Ef" }, "Enter the supervisor's full name."],
    [{ name: "E".repeat(101) }, "Use at most 100 characters."],
    [{ email: "efua" }, "Enter a full email address."],
    [
      { phone: "024 123 4567" },
      "Enter the number with its country code, such as +233 24 123 4567.",
    ],
    [{ title: " " }, "Enter their title."],
    [{ title: "T".repeat(121) }, "Use at most 120 characters."],
  ])("refuses %o", async (person, message) => {
    await expect(add(person)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message,
    })
    expect(await rowsOf()).toEqual([])
  })
})

describe("removing someone", () => {
  it("leaves a confirmed supervisor confirmed, logs it once, and keeps the row when they are added again", async () => {
    const { id } = await ask(abena, "IGA-2026-002")

    await add()

    const [entry] = await rowsOf()

    await remove(entry!.id)
    // By someone else, a moment later.
    await remove(entry!.id, ama)

    expect(await read()).toEqual([])
    expect(await requestOf(id)).toMatchObject({ status: "confirmed" })
    expect((await listLines()).slice(1)).toMatchObject([
      {
        action: "list_person_removed",
        actorId: akua,
        groupId: mechanical,
        oldValue: { id: entry!.id, email: EFUA.email, title: "Lecturer" },
      },
    ])

    await add()

    expect(await read()).toHaveLength(1)
    expect(await rowsOf()).toHaveLength(2)
    expect(
      await database
        .select({
          id: supervisorListPeople.id,
          removedBy: supervisorListPeople.removedBy,
        })
        .from(supervisorListPeople)
        .where(
          and(
            eq(supervisorListPeople.email, EFUA.email),
            isNotNull(supervisorListPeople.removedAt)
          )
        )
    ).toEqual([{ id: entry!.id, removedBy: akua }])
  })
})
