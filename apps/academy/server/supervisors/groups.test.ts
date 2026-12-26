import { createFakeTransport, type FakeTransport } from "@imhogen/engine/email"
import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  notifications,
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { ContactFields, GroupFields } from "@/lib/group-fields"

import { setUpAccount } from "@/server/accounts/set-up-account"

import { askForSupervisor } from "./ask-for-supervisor"
import { addContact, removeContact } from "./change-contacts"
import { groupsOf } from "./groups-of"
import { listGroups, openGroup } from "./read-groups"
import { addGroup, changeGroup } from "./save-group"

const database = createTestDatabase()

const KNUST = "KNUST — Kwame Nkrumah Univ. of Science & Tech"

const MECHANICAL = {
  kind: "department",
  university: KNUST,
  department: "Mechanical",
  emailDomains: "university.example",
} as const satisfies GroupFields

const ASSOCIATION = {
  kind: "association",
  name: "MechEng Student Assoc.",
} as const satisfies GroupFields

const AKUA = "department.contact@university.example"

const NOT_FOUND = { code: "NOT_FOUND", message: "Page not found" }

let transport: FakeTransport

let ama: string

let akua: string

let kwaku: string

let mechanical: string

let association: string

const as = (actor: string) => ({ database, actor, transport })

async function addPerson(
  name: string,
  email: string,
  persona?: "student" | "lecturer",
  emailVerified = true
) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified })
    .returning()

  if (persona) {
    await database.insert(personProfiles).values({
      persona,
      personId: person!.id,
      // Each their own, or the student rule would match two of them.
      phone: `+23324${String(1_000_000 + email.length * 1000 + name.length)}`,
      university: KNUST,
      department: "Mechanical",
    })
  }

  return person!.id
}

const contact = (
  groupId: string,
  email: string,
  more: Partial<ContactFields> = {},
  actor = ama
) =>
  addContact({
    ctx: as(actor),
    input: {
      groupId,
      email,
      name: "Prof. Akua Sarpong",
      position:
        groupId === association ? "association_admin" : "department_contact",
      howChecked: "Called the department office",
      ...more,
    },
  })

const contactsIn = (groupId: string) =>
  database
    .select()
    .from(supervisorContacts)
    .where(eq(supervisorContacts.groupId, groupId))
    .orderBy(asc(supervisorContacts.addedAt))

const logOf = (groupId: string) =>
  database
    .select()
    .from(supervisorLog)
    .where(eq(supervisorLog.groupId, groupId))
    .orderBy(asc(supervisorLog.createdAt))

const open = (groupId: string, actor: string) =>
  openGroup({ ctx: as(actor), input: { groupId } })

const list = async (search = "", actor = ama) => {
  const found = await listGroups({ ctx: as(actor), input: { search } })

  return [...found.departments, ...found.associations].map((group) => [
    group.department ?? group.name,
    group.contacts,
  ])
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport = createFakeTransport()

  ama = await addPerson("Ama Owusu", "ops@imhogen.example")
  await database
    .insert(personCompanyRoles)
    .values({ personId: ama, role: "IMHOGEN" })
  akua = await addPerson("Prof. Akua Sarpong", AKUA, "lecturer")
  kwaku = await addPerson(
    "Kwaku Boateng",
    "student.lead@university.example",
    "student"
  )
  mechanical = (await addGroup({ ctx: as(ama), input: MECHANICAL })).id
  association = (await addGroup({ ctx: as(ama), input: ASSOCIATION })).id
})

afterAll(async () => {
  await database.pool.end()
})

describe("adding and changing a department or an association", () => {
  it("saves it with its log line, the domains as they are stored", async () => {
    const { id } = await addGroup({
      ctx: as(ama),
      input: {
        ...MECHANICAL,
        department: "Agricultural",
        emailDomains: "@University.example, uni.example",
      },
    })

    const fields = {
      kind: "department",
      university: KNUST,
      department: "Agricultural",
      emailDomains: ["university.example", "uni.example"],
    }

    expect((await open(id, ama)).group).toMatchObject(fields)
    expect(await logOf(id)).toMatchObject([
      { action: "group_added", actorId: ama, newValue: fields },
    ])
  })

  it("refuses one already listed, whatever the case, and when two are added at once", async () => {
    await expect(
      addGroup({
        ctx: as(ama),
        input: { ...MECHANICAL, university: KNUST.toLowerCase() },
      })
    ).rejects.toMatchObject({ message: "This department is already listed." })
    await expect(
      addGroup({
        ctx: as(ama),
        input: { ...ASSOCIATION, name: "mecheng  student assoc." },
      })
    ).rejects.toMatchObject({ message: "This association is already listed." })

    const twice = { ...ASSOCIATION, name: "SAE Chapter" }

    const both = await Promise.allSettled([
      addGroup({ ctx: as(ama), input: twice }),
      addGroup({ ctx: as(ama), input: twice }),
    ])

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await database.select().from(supervisorGroups)).toHaveLength(3)
  })

  it("changes one, logs what it was, and writes no line when nothing changed", async () => {
    const change = (input: GroupFields) =>
      changeGroup({ ctx: as(ama), input: { ...input, groupId: mechanical } })

    await change(MECHANICAL)
    expect(await logOf(mechanical)).toHaveLength(1)

    await change({ ...MECHANICAL, emailDomains: "uni.example" })
    expect((await open(mechanical, ama)).group.emailDomains).toEqual([
      "uni.example",
    ])
    expect((await logOf(mechanical))[1]).toMatchObject({
      action: "group_changed",
      actorId: ama,
      oldValue: { emailDomains: ["university.example"] },
      newValue: { emailDomains: ["uni.example"] },
    })

    // Never into one that is listed, or into the other kind.
    await addGroup({
      ctx: as(ama),
      input: { ...MECHANICAL, department: "Chemical" },
    })
    await expect(
      change({ ...MECHANICAL, department: "Chemical" })
    ).rejects.toMatchObject({ message: "This department is already listed." })
    await expect(
      change({ ...ASSOCIATION, name: "Other" })
    ).rejects.toMatchObject(NOT_FOUND)
  })
})

describe("who may", () => {
  it("nobody but IMHOGEN's staff lists or changes anything, not even a contact", async () => {
    await contact(mechanical, AKUA)

    const [row] = await contactsIn(mechanical)
    const lines = (await logOf(mechanical)).length

    for (const actor of [akua, kwaku]) {
      const ctx = as(actor)

      for (const refused of [
        () => list("", actor),
        () => addGroup({ ctx, input: { ...ASSOCIATION, name: "Mine" } }),
        () =>
          changeGroup({
            ctx,
            input: { ...MECHANICAL, emailDomains: "a.b", groupId: mechanical },
          }),
        () => contact(mechanical, "friend@university.example", {}, actor),
        () => removeContact({ ctx, input: { contactId: row!.id } }),
      ]) {
        await expect(refused()).rejects.toMatchObject(NOT_FOUND)
      }
    }

    expect(await contactsIn(mechanical)).toEqual([row])
    expect(await logOf(mechanical)).toHaveLength(lines)
    expect(await database.select().from(supervisorGroups)).toHaveLength(2)
  })

  it("a contact opens their own group, without how anyone was checked", async () => {
    await contact(mechanical, AKUA)

    const theirs = await open(mechanical, akua)
    const staffs = await open(mechanical, ama)

    expect(theirs).toMatchObject({
      canChange: false,
      contacts: [{ email: AKUA, hasAccount: true, addedBy: "Ama Owusu" }],
    })
    expect(JSON.stringify(theirs)).not.toContain("Called")
    expect(staffs).toMatchObject({
      canChange: true,
      contacts: [{ howChecked: "Called the department office" }],
    })

    await expect(open(association, akua)).rejects.toMatchObject(NOT_FOUND)
    await expect(open(mechanical, kwaku)).rejects.toMatchObject(NOT_FOUND)
    await expect(open("not-an-id", ama)).rejects.toMatchObject(NOT_FOUND)
  })

  it("an account with the contact's email that is not confirmed gets nothing", async () => {
    const waiting = await addPerson("New", "new@uni.example", undefined, false)

    await contact(mechanical, "new@uni.example")

    expect(await groupsOf(database, waiting)).toEqual([])
    await expect(open(mechanical, waiting)).rejects.toMatchObject(NOT_FOUND)
    expect((await open(mechanical, ama)).contacts[0]!.hasAccount).toBe(false)
  })
})

describe("the list", () => {
  it("counts the contacts there are now, and narrows by name or university", async () => {
    await contact(mechanical, AKUA)
    await contact(mechanical, "second@university.example")

    const [first] = await contactsIn(mechanical)

    await removeContact({ ctx: as(ama), input: { contactId: first!.id } })

    const department = ["Mechanical", 1]
    const chapter = ["MechEng Student Assoc.", 0]

    expect(await list()).toEqual([department, chapter])
    expect(await list("mech")).toEqual([department, chapter])
    expect(await list("nkrumah")).toEqual([department])
    expect(await list("student assoc")).toEqual([chapter])
    expect(await list("nothing")).toEqual([])
    // In neither the names nor the university.
    expect(await list("at")).toEqual([])
  })
})

describe("adding a contact", () => {
  it("with an account: the bell and an email lead to the waiting list", async () => {
    await contact(mechanical, AKUA.toUpperCase())

    const title = `You now confirm supervisors for Mechanical at ${KNUST}`

    expect(await database.select().from(notifications)).toMatchObject([
      {
        personId: akua,
        kind: "added_as_contact",
        title,
        path: "/supervisors",
      },
    ])
    expect(transport.sent).toMatchObject([{ to: AKUA, subject: title }])
    expect(transport.sent[0]!.text).toMatch(/\/supervisors$/)
    expect((await logOf(mechanical))[1]).toMatchObject({
      action: "contact_added",
      actorId: ama,
      personId: akua,
      newValue: { email: AKUA, howChecked: "Called the department office" },
    })
  })

  it("without one: the email leads to sign-up, and nothing in it signs them in", async () => {
    await contact(association, "patron@university.example", {
      position: "faculty_patron",
    })

    expect(await database.select().from(notifications)).toEqual([])
    expect(transport.sent[0]!.text).toMatch(/\/sign-up$/)
    expect(transport.sent[0]!.text).toContain("MechEng Student Assoc.")
  })

  it("refuses an email that is a contact here already, but not of another group", async () => {
    await contact(mechanical, AKUA)

    await expect(contact(mechanical, AKUA.toUpperCase())).rejects.toMatchObject(
      {
        message: "This person is already a contact here.",
      }
    )

    await contact(association, AKUA)

    expect((await groupsOf(database, akua)).map(({ id }) => id)).toEqual([
      mechanical,
      association,
    ])
    expect(transport.sent).toHaveLength(2)
  })

  it("refuses a student for a department, by any spelling of their email, and allows one for an association", async () => {
    for (const email of [
      "student.lead@university.example",
      "student.lead+staff@university.example",
    ]) {
      await expect(contact(mechanical, email)).rejects.toMatchObject({
        message: "A student cannot be a department contact.",
      })
    }

    expect(await contactsIn(mechanical)).toEqual([])
    await contact(association, "student.lead@university.example")
    expect(await contactsIn(association)).toHaveLength(1)
  })

  // Each step must wait for the account the other holds, whichever is first.
  it.each([["the contact"], ["the account"]])(
    "never leaves a student as a department contact when both are saved at once, %s first",
    async (first) => {
      const email = "new.person@university.example"
      const person = await addPerson("New Person", email)
      const holder = await database.pool.connect()

      const untilWaiting = (count: number) =>
        vi.waitFor(async () => {
          const { rows } = await database.pool.query(
            "SELECT pid FROM pg_locks WHERE NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())"
          )

          expect(rows).toHaveLength(count)
        }, 5000)

      const steps = [
        () => contact(mechanical, email),
        async () => {
          await setUpAccount({
            ctx: as(person),
            input: {
              persona: "student",
              phone: "+233 24 765 4321",
              university: KNUST,
              department: "Mechanical",
              workspaceName: "Mine",
            },
          })
        },
      ]

      const running: Promise<PromiseSettledResult<void>[]>[] = []

      try {
        await holder.query("BEGIN")
        await holder.query(
          "SELECT id FROM people WHERE id = $1 FOR NO KEY UPDATE",
          [person]
        )

        for (const step of first === "the contact"
          ? steps
          : steps.toReversed()) {
          running.push(Promise.allSettled([step()]))
          await untilWaiting(running.length)
        }
      } finally {
        await holder.query("COMMIT")
        holder.release()
        await Promise.all(running)
      }

      const results = (await Promise.all(running)).flat()

      expect(results.map(({ status }) => status).toSorted()).toEqual([
        "fulfilled",
        "rejected",
      ])
      expect(results.find(({ status }) => status === "rejected")).toMatchObject(
        {
          reason: { message: "A student cannot be a department contact." },
        }
      )

      const profiles = await database
        .select()
        .from(personProfiles)
        .where(eq(personProfiles.personId, person))

      expect(profiles.length + (await contactsIn(mechanical)).length).toBe(1)
    }
  )

  it("refuses the position of the other kind", async () => {
    await expect(
      contact(mechanical, AKUA, { position: "faculty_patron" })
    ).rejects.toMatchObject({ message: "Choose their position." })
    await expect(
      contact(association, AKUA, { position: "department_contact" })
    ).rejects.toMatchObject({ message: "Choose their position." })
  })

  it("nobody makes themselves a contact, staff included", async () => {
    await expect(
      contact(association, "ops+me@imhogen.example")
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(await contactsIn(association)).toEqual([])
  })
})

describe("removing a contact", () => {
  // The team of IGA-2026-002 waits for Akua.
  async function waiting() {
    const [project] = await database
      .insert(projects)
      .values({
        name: "Cassava Flour Line",
        requestId: "IGA-2026-002",
        serviceTrack: "AC-PR-B",
      })
      .returning()

    await database
      .insert(personProjectRoles)
      .values({ projectId: project!.id, personId: kwaku, role: "PL" })

    return askForSupervisor({
      ctx: as(kwaku),
      input: {
        projectId: project!.id,
        teamKind: "university_course",
        groupId: mechanical,
        name: "Dr. Efua Quaye",
        email: "efua.quaye@university.example",
      },
    })
  }

  const requestOf = async (id: string) => {
    const [request] = await database
      .select()
      .from(supervisorRequests)
      .where(eq(supervisorRequests.id, id))

    return request
  }

  const remove = async (email: string) => {
    const row = (await contactsIn(mechanical)).findLast(
      (each) => each.email === email
    )

    await removeContact({ ctx: as(ama), input: { contactId: row!.id } })

    return row!.id
  }

  it("moves the waiting request to IMHOGEN with the reason No contact, and tells the staff", async () => {
    await contact(mechanical, AKUA)

    const { id, waitsFor } = await waiting()

    expect(waitsFor).toBe("contact")
    transport.sent.length = 0

    await remove(AKUA)

    expect(await requestOf(id)).toMatchObject({
      status: "waiting",
      waitsFor: "imhogen",
      imhogenReason: "no_contact",
    })
    expect(transport.sent).toMatchObject([
      {
        to: "ops@imhogen.example",
        subject: "Confirm a supervisor for Cassava Flour Line",
      },
    ])
    expect(transport.sent[0]!.text).toContain("No contact")
  })

  it("leaves the request with the contact who is still there", async () => {
    await contact(mechanical, AKUA)
    await contact(mechanical, "second@university.example")

    const { id } = await waiting()

    await remove(AKUA)
    expect(await requestOf(id)).toMatchObject({ waitsFor: "contact" })
  })

  it("ends their access and keeps the row, logs it once, and lets them be added again", async () => {
    await contact(mechanical, AKUA)

    const contactId = await remove(AKUA)

    await expect(open(mechanical, akua)).rejects.toMatchObject(NOT_FOUND)
    // By someone else, a moment later.
    await removeContact({ ctx: as(ama), input: { contactId } })
    expect((await logOf(mechanical)).slice(2)).toMatchObject([
      {
        action: "contact_removed",
        actorId: ama,
        personId: akua,
        oldValue: { email: AKUA },
      },
    ])

    await contact(mechanical, AKUA)

    expect((await open(mechanical, akua)).contacts).toHaveLength(1)
    expect(await contactsIn(mechanical)).toMatchObject([
      { id: contactId, removedBy: ama },
      { removedAt: null },
    ])
    expect(transport.sent.filter(({ to }) => to === AKUA)).toHaveLength(2)
  })
})
