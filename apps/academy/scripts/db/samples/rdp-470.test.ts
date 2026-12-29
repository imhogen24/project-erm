import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  emailLog,
  notifications,
  people,
  projectClients,
  projectInvitations,
  projects,
  toolRecords,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { isSetUp } from "@/server/accounts/is-set-up"
import {
  listSharedProjects,
  readClientProject,
} from "@/server/clients/read-shared"
import { listMyInvitations } from "@/server/projects/my-invitations"
import { readTeam } from "@/server/projects/read-team"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  CLIENT_PORTAL_PROJECT,
  akuaBoateng,
  clientPortalSample,
  esiQuaye,
  kwabenaDarko,
} from "./rdp-470"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([clientPortalSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function personByEmail(email: string) {
  const [person] = await database
    .select()
    .from(people)
    .where(eq(people.email, email))

  return person!
}

async function projectRow() {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, CLIENT_PORTAL_PROJECT))

  return project!
}

it("seeds P1 open for a change, P2 approved, P3 open, one client and one waiting invitation", async () => {
  const project = await projectRow()
  const lead = await personByEmail(akuaBoateng.email)
  const viewer = await personByEmail(kwabenaDarko.email)
  const waiting = await personByEmail(esiQuaye.email)

  // Neither client has set up a student or lecturer account.
  expect(await isSetUp({ ctx: { database, actor: viewer.id } })).toBe(false)
  expect(await isSetUp({ ctx: { database, actor: waiting.id } })).toBe(false)

  // Leader sees both on Team.
  const team = await readTeam({
    ctx: { database, actor: lead.id },
    input: { projectId: project.id },
  })

  expect(team.clients.hasPortal).toBe(true)
  expect(team.clients.mayInvite).toBe(true)
  expect(team.clients.rows).toMatchObject([
    {
      name: kwabenaDarko.name,
      email: kwabenaDarko.email,
      status: "accepted",
      isOnProject: true,
    },
    {
      name: esiQuaye.name,
      email: esiQuaye.email,
      status: "pending",
      isOnProject: false,
    },
  ])

  // Draft of P1.1 has the updated >=180 kg/hr text.
  const [draft] = await database
    .select({ payload: toolRecords.payload, state: toolRecords.state })
    .from(toolRecords)
    .where(eq(toolRecords.projectId, project.id))
    .then((rows) => rows.filter((row) => row.state === "draft"))

  const [p11] = await database
    .select({ payload: toolRecords.payload, state: toolRecords.state })
    .from(toolRecords)
    .where(eq(toolRecords.projectId, project.id))
    .then((rows) =>
      rows.filter((row) =>
        String(row.payload.primaryObjective ?? "").includes(">=180 kg/hr")
      )
    )

  expect(draft).toBeDefined()
  expect(p11?.state).toBe("draft")
  expect(DESIGN_BRIEF).toBe("02A-P1.1")

  // Client sees 2 of 7 phases approved and nothing about the open change on P1.
  const tiles = await listSharedProjects({
    ctx: { database, actor: viewer.id },
  })

  expect(tiles).toMatchObject([
    {
      id: project.id,
      title: "Cassava Grater for Akuafo Foods",
      code: CLIENT_PORTAL_PROJECT,
      route: "Product design",
      progress: "2 of 7 phases approved",
      status: null,
    },
  ])

  const shown = await readClientProject({
    ctx: { database, actor: viewer.id },
    input: { projectId: project.id },
  })

  expect(shown.leader).toBe("Akua Boateng")
  expect(shown.supervisor).toBe("Dr. K. Mensah-Bonsu")
  expect(shown.phases.map(({ sn, state, version }) => [sn, state, version])).toEqual([
    [1, "approved", 1],
    [2, "approved", 1],
    [3, "not_approved", null],
    [4, "not_approved", null],
    [5, "not_approved", null],
    [6, "not_approved", null],
    [7, "not_approved", null],
  ])

  // Waiting client sees one client invitation.
  const pending = await listMyInvitations({ database, actor: waiting.id })

  expect(pending).toMatchObject([
    {
      project: { title: "Cassava Grater for Akuafo Foods" },
      kind: "client",
    },
  ])
})

it("sends no real email, and changes nothing when seeded again", async () => {
  const snapshot = async () => ({
    clients: await database
      .select()
      .from(projectClients)
      .orderBy(asc(projectClients.id)),
    invitations: await database
      .select()
      .from(projectInvitations)
      .orderBy(asc(projectInvitations.id)),
    emails: (await database.select().from(emailLog)).length,
    told: (await database.select().from(notifications)).length,
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
})
