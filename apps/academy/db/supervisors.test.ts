import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  people,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorListPeople,
  supervisorRequests,
} from "./schema"
import { createTestDatabase, resetTestData } from "./testing"

const database = createTestDatabase()

let ama: string

let groupId: string

const department = {
  kind: "department",
  university: "KNUST",
  department: "Mechanical",
  emailDomains: ["university.example"],
} as const

const addGroup = (values: Partial<typeof supervisorGroups.$inferInsert>) =>
  database
    .insert(supervisorGroups)
    .values({
      ...department,
      emailDomains: [...department.emailDomains],
      createdBy: ama,
      ...values,
    })
    .returning()

beforeEach(async () => {
  await resetTestData(database)

  const [person] = await database
    .insert(people)
    .values({ name: "Ama Owusu", email: "ops@imhogen.example" })
    .returning()

  ama = person!.id

  const [group] = await addGroup({})

  groupId = group!.id
})

afterAll(async () => {
  await database.pool.end()
})

// The constraint a refused write names.
const refusedBy = (constraint: string) => ({ cause: { constraint } })

const EMAIL = "supervisor.cl3@university.example"

describe.each([
  {
    who: "a contact",
    table: supervisorContacts,
    unique: "supervisor_contacts_email_unique",
    add: (group: string, email = EMAIL) =>
      database.insert(supervisorContacts).values({
        groupId: group,
        email,
        name: "Prof. Akua Sarpong",
        position: "department_contact",
        howChecked: "Called the department office",
        addedBy: ama,
      }),
  },
  {
    who: "a person on a list",
    table: supervisorListPeople,
    unique: "supervisor_list_people_email_unique",
    add: (group: string, email = EMAIL) =>
      database.insert(supervisorListPeople).values({
        groupId: group,
        email,
        name: "Dr. K. Mensah-Bonsu",
        title: "Senior Lecturer",
        addedBy: ama,
      }),
  },
])("$who", ({ table, unique, add }) => {
  it("is there once for each email, and can be added again once removed", async () => {
    await add(groupId)
    await expect(add(groupId)).rejects.toMatchObject(refusedBy(unique))

    await database.update(table).set({ removedBy: ama, removedAt: new Date() })
    await add(groupId)
    await expect(add(groupId)).rejects.toMatchObject(refusedBy(unique))

    expect(await database.select().from(table)).toHaveLength(2)
  })

  it("can be in two groups", async () => {
    const [other] = await addGroup({ department: "Chemical" })

    await add(groupId)
    await add(other!.id)
  })

  it("has a lower-case email, and both or neither of who removed them and when", async () => {
    await expect(add(groupId, "Ama@x.example")).rejects.toThrow()
    await add(groupId)
    await expect(
      database.update(table).set({ removedAt: new Date() })
    ).rejects.toThrow()
  })
})

describe("a group", () => {
  const association = {
    kind: "association",
    university: null,
    department: null,
    emailDomains: [],
    name: "MechEng Student Assoc.",
  } as const

  it("exists once, whatever the case", async () => {
    await expect(addGroup({ university: "knust" })).rejects.toMatchObject(
      refusedBy("supervisor_groups_department_unique")
    )
    await addGroup({ ...association, emailDomains: [] })
    await expect(
      addGroup({
        ...association,
        emailDomains: [],
        name: "MECHENG student assoc.",
      })
    ).rejects.toMatchObject(refusedBy("supervisor_groups_name_unique"))
  })

  it.each([
    ["a department with no university", { university: null }],
    ["a department with no domain", { emailDomains: [] }],
    ["a department with a name", { name: "Mechanical" }],
    [
      "an association with no name",
      { ...association, emailDomains: [], name: null },
    ],
    [
      "an association with a domain",
      { ...association, emailDomains: ["x.example"] },
    ],
  ])("is refused as %s", async (_name, values) => {
    await expect(
      addGroup({ department: "Chemical", ...values })
    ).rejects.toMatchObject(refusedBy("supervisor_groups_fields"))
  })
})

describe("a supervisor request", () => {
  it("is the only one waiting or confirmed for its project", async () => {
    const [project] = await database
      .insert(projects)
      .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
      .returning()

    const waiting = {
      projectId: project!.id,
      teamKind: "independent",
      supervisorName: "Ing. Adwoa Badu",
      supervisorEmail: "a.badu@slicers.example",
      askedBy: ama,
      waitsFor: "imhogen",
      imhogenReason: "independent_team",
      movedAt: new Date(),
    } as const

    const decided = { decidedBy: ama, decidedAt: new Date() }

    const add = (values: Partial<typeof supervisorRequests.$inferInsert>) =>
      database.insert(supervisorRequests).values({ ...waiting, ...values })

    await add({})

    for (const second of [{}, { status: "confirmed", ...decided }] as const) {
      await expect(add(second)).rejects.toMatchObject(
        refusedBy("supervisor_requests_open_unique")
      )
    }

    await add({ status: "withdrawn" })
    await add({ status: "refused", reason: "No", ...decided })
    await expect(add({ status: "refused", ...decided })).rejects.toMatchObject(
      refusedBy("supervisor_requests_reason")
    )
  })
})
