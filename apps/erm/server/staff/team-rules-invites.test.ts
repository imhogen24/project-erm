import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { systemPerson, type Role } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import {
  acceptInvite,
  createInvite,
  getInvite,
} from "@/server/invites/invites"
import {
  RoleConflictError,
  RoleTakenError,
} from "@/server/staff/team-rules"
import { joinRoster } from "@/server/team/team-assignment"
import { companyRolesOf, rolesOn } from "@imhogen/engine/permissions"

const database = createTestDatabase()

const baseURL = "http://localhost:3000"

let admin: string

async function addPerson(
  name: string,
  options: { email?: string; confirmed?: boolean; withPassword?: boolean } = {}
) {
  const email =
    options.email ?? `${name.toLowerCase().replaceAll(/\s+/g, "-")}-${Math.random()}@imhogen.test`

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email, email_verified, account_type) VALUES ($1, $2, $3, 'staff') RETURNING id",
    [name, email, options.confirmed ?? true]
  )

  const id = rows[0]!.id

  if (options.withPassword ?? true) {
    await database.pool.query(
      "INSERT INTO accounts (person_id, account_id, provider_id, password) VALUES ($1, $2, 'credential', 'hashed')",
      [id, id]
    )
  }

  return { id, email, name }
}

async function addProject(name = "Cassava Dryer") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track, status) VALUES ($1, $2, 'Tier_1', 'active') RETURNING id",
    [name, `T1-${crypto.randomUUID()}`]
  )

  return rows[0]!.id
}

async function hold(personId: string, projectId: string, role: Role) {
  await database.pool.query(
    "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
    [personId, projectId, role]
  )
}

async function qualify(personId: string, role: Role) {
  await database.pool.query(
    "INSERT INTO person_company_roles (person_id, role) VALUES ($1, $2)",
    [personId, role]
  )
}

function tokenFrom(link: string) {
  return link.split("/invite/")[1]!
}

beforeEach(async () => {
  await resetTestData(database)
  admin = (await addPerson("Admin")).id
  await qualify(admin, "IT/Admin")
})

afterAll(async () => {
  await database.pool.end()
})

describe("team rules on createInvite", () => {
  it("refuses giving a second LE, PM or OM to someone who already has an account", async () => {
    const project = await addProject()
    const currentLe = await addPerson("Kojo Antwi")
    const currentPm = await addPerson("Ama Owusu")
    const currentOm = await addPerson("Kwabena Asante")
    const other = await addPerson("Fiifi Acquah")

    await hold(currentLe.id, project, "LE")
    await hold(currentPm.id, project, "PM")
    await hold(currentOm.id, project, "OM")

    await expect(
      createInvite(
        database,
        admin,
        { email: other.email, name: other.name, projectId: project, roles: ["LE"] },
        { baseURL }
      )
    ).rejects.toThrow("This project already has a Lead Engineer.")

    await expect(
      createInvite(
        database,
        admin,
        { email: other.email, name: other.name, projectId: project, roles: ["PM"] },
        { baseURL }
      )
    ).rejects.toThrow("This project already has a PM")

    await expect(
      createInvite(
        database,
        admin,
        { email: other.email, name: other.name, projectId: project, roles: ["OM"] },
        { baseURL }
      )
    ).rejects.toThrow("This project already has a OM")

    expect(await rolesOn(database, other.id, project)).toEqual([])
  })

  it("refuses making the PM the LE or the LE the PM for an existing account", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")

    await hold(ama.id, project, "PM")

    await expect(
      createInvite(
        database,
        admin,
        { email: ama.email, name: ama.name, projectId: project, roles: ["LE"] },
        { baseURL }
      )
    ).rejects.toThrow(
      "Ama Owusu is the Project Manager of this project, so they cannot be its Lead Engineer."
    )

    const otherProject = await addProject("Rice Mill")
    const kojo = await addPerson("Kojo Antwi")

    await hold(kojo.id, otherProject, "LE")

    await expect(
      createInvite(
        database,
        admin,
        {
          email: kojo.email,
          name: kojo.name,
          projectId: otherProject,
          roles: ["PM"],
        },
        { baseURL }
      )
    ).rejects.toThrow(
      "Kojo Antwi is the Lead Engineer of this project, so they cannot be its Project Manager."
    )
  })

  it("refuses asking for both PM and LE on one project, but allows both company-wide", async () => {
    const project = await addProject()
    const person = await addPerson("Esi Mensah")

    await expect(
      createInvite(
        database,
        admin,
        {
          email: person.email,
          name: person.name,
          projectId: project,
          roles: ["PM", "LE"],
        },
        { baseURL }
      )
    ).rejects.toThrow(
      "One person cannot be Project Manager and Lead Engineer of the same project."
    )

    await expect(
      createInvite(
        database,
        admin,
        {
          email: "newcomer@imhogen.test",
          name: "Newcomer",
          projectId: project,
          roles: ["PM", "LE"],
        },
        { baseURL }
      )
    ).rejects.toBeInstanceOf(RoleConflictError)

    const companyWide = await createInvite(
      database,
      admin,
      {
        email: person.email,
        name: person.name,
        projectId: null,
        roles: ["PM", "LE"],
      },
      { baseURL }
    )

    expect(companyWide.status).toBe("added")
    expect((await companyRolesOf(database, person.id)).sort()).toEqual([
      "LE",
      "PM",
    ])
  })

  it("refuses sending an invite link when the project already has that one-person role", async () => {
    const project = await addProject()
    const le = await addPerson("Kojo Antwi")

    await hold(le.id, project, "LE")

    await expect(
      createInvite(
        database,
        admin,
        {
          email: "fresh@imhogen.test",
          name: "Fresh Engineer",
          projectId: project,
          roles: ["LE"],
        },
        { baseURL }
      )
    ).rejects.toThrow("This project already has a Lead Engineer.")

    const { rows } = await database.pool.query(
      "SELECT id FROM invitations WHERE email = 'fresh@imhogen.test'"
    )

    expect(rows).toEqual([])
  })

  it("never refuses re-giving a role the person already holds, even on a broken project", async () => {
    const project = await addProject()
    const ama = await addPerson("Ama Owusu")
    const kojo = await addPerson("Kojo Antwi")

    await hold(ama.id, project, "PM")
    await hold(ama.id, project, "LE")
    await hold(kojo.id, project, "LE")

    const result = await createInvite(
      database,
      admin,
      {
        email: ama.email,
        name: ama.name,
        projectId: project,
        roles: ["PM", "LE"],
      },
      { baseURL }
    )

    expect(result).toEqual({ status: "added", personId: ama.id })
  })
})

describe("team rules on acceptInvite", () => {
  it("refuses accepting an LE link when someone else became LE meanwhile, leaving nothing saved and the invite unused", async () => {
    const project = await addProject()

    const created = await createInvite(
      database,
      admin,
      {
        email: "late-le@imhogen.test",
        name: "Late Engineer",
        projectId: project,
        roles: ["LE"],
      },
      { baseURL }
    )

    expect(created.status).toBe("invited")
    const token = tokenFrom(created.status === "invited" ? created.link : "")

    const taken = await addPerson("Kojo Antwi")
    await hold(taken.id, project, "LE")

    await expect(
      acceptInvite(database, token, "long-enough-password")
    ).rejects.toThrow(
      "This project already has a Lead Engineer. Ask IT/Admin for a new invite."
    )

    const { rows: createdPeople } = await database.pool.query(
      "SELECT id FROM people WHERE email = 'late-le@imhogen.test'"
    )

    expect(createdPeople).toEqual([])

    const { rows: projectRoles } = await database.pool.query(
      "SELECT person_id, role FROM person_project_roles WHERE project_id = $1",
      [project]
    )

    expect(projectRoles).toEqual([{ person_id: taken.id, role: "LE" }])

    // The invite is still unused.
    await expect(getInvite(database, token)).resolves.toMatchObject({
      email: "late-le@imhogen.test",
    })
  })

  it("refuses accepting a PM link when someone else became PM meanwhile, with the accept suffix", async () => {
    const project = await addProject()

    const created = await createInvite(
      database,
      admin,
      {
        email: "late-pm@imhogen.test",
        name: "Late Manager",
        projectId: project,
        roles: ["PM"],
      },
      { baseURL }
    )

    const token = tokenFrom(created.status === "invited" ? created.link : "")

    const taken = await addPerson("Ama Owusu")
    await hold(taken.id, project, "PM")

    await expect(
      acceptInvite(database, token, "long-enough-password")
    ).rejects.toThrow(
      "This project already has a PM. Ask IT/Admin for a new invite."
    )
  })

  it("refuses accepting an LE link when that unconfirmed person became PM meanwhile", async () => {
    const project = await addProject()

    const ama = await addPerson("Ama Owusu", {
      confirmed: false,
      withPassword: false,
    })

    const created = await createInvite(
      database,
      admin,
      {
        email: ama.email,
        name: ama.name,
        projectId: project,
        roles: ["LE"],
      },
      { baseURL }
    )

    const token = tokenFrom(created.status === "invited" ? created.link : "")

    await hold(ama.id, project, "PM")

    await expect(
      acceptInvite(database, token, "long-enough-password")
    ).rejects.toThrow(
      "Ama Owusu is the Project Manager of this project, so they cannot be its Lead Engineer. Ask IT/Admin for a new invite."
    )

    // Still unconfirmed, no password saved, no LE role added.
    const { rows } = await database.pool.query<{ email_verified: boolean }>(
      "SELECT email_verified FROM people WHERE id = $1",
      [ama.id]
    )

    expect(rows[0]?.email_verified).toBe(false)
    expect(await rolesOn(database, ama.id, project)).toEqual(["PM"])
  })

  it("lets only one of two simultaneous LE accepts succeed on the same project", async () => {
    const project = await addProject()

    const first = await createInvite(
      database,
      admin,
      {
        email: "first-le@imhogen.test",
        name: "First LE",
        projectId: project,
        roles: ["LE"],
      },
      { baseURL }
    )

    const second = await createInvite(
      database,
      admin,
      {
        email: "second-le@imhogen.test",
        name: "Second LE",
        projectId: project,
        roles: ["LE"],
      },
      { baseURL }
    )

    const results = await Promise.allSettled([
      acceptInvite(
        database,
        tokenFrom(first.status === "invited" ? first.link : ""),
        "long-enough-password"
      ),
      acceptInvite(
        database,
        tokenFrom(second.status === "invited" ? second.link : ""),
        "long-enough-password"
      ),
    ])

    const fulfilled = results.filter((each) => each.status === "fulfilled")
    const rejected = results.filter((each) => each.status === "rejected")

    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0]!.reason).toBeInstanceOf(RoleTakenError)
  })
})

describe("joinRoster", () => {
  it("gives only AE and only to rostered engineers who hold no role on the project", async () => {
    const project = await addProject()
    const pm = await addPerson("Ama Owusu")
    const le = await addPerson("Kojo Antwi")
    const fresh = await addPerson("Fiifi Acquah")

    await qualify(pm.id, "LE")
    await qualify(le.id, "LE")
    await qualify(fresh.id, "AE")

    await hold(pm.id, project, "PM")
    await hold(le.id, project, "LE")

    await database.pool.query(
      "INSERT INTO people (id, name, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [systemPerson.id, systemPerson.name, systemPerson.email]
    )

    await database.transaction(async (transaction) => {
      await joinRoster(transaction, project, {
        roster: [
          { engineer: pm.name },
          { engineer: le.name },
          { engineer: fresh.name },
        ],
      })
    })

    expect(await rolesOn(database, pm.id, project)).toEqual(["PM"])
    expect(await rolesOn(database, le.id, project)).toEqual(["LE"])
    expect(await rolesOn(database, fresh.id, project)).toEqual(["AE"])
  })
})
