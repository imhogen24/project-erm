import { asc, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  emailLog,
  notifications,
  people,
  projects,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { teamCountsText } from "@/lib/team-overview"
import { openProject } from "@/server/projects/with-project"
import { readTeamOverview } from "@/server/workspaces/read-team-overview"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  efuaLate,
  OVERVIEW_CLOSED_PROJECT,
  OVERVIEW_LATE_PROJECT,
  OVERVIEW_SETUP_PROJECT,
  OVERVIEW_WAITING_PROJECT,
  OVERVIEW_WORKSPACE,
  selormOwner,
  teamOverviewSample,
} from "./rdp-469"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const database = createTestDatabase()

const all = withSamples([teamOverviewSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function ids() {
  const [owner] = await database
    .select()
    .from(people)
    .where(eq(people.email, selormOwner.email))

  const [member] = await database
    .select()
    .from(people)
    .where(eq(people.email, efuaLate.email))

  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.name, OVERVIEW_WORKSPACE))

  return { owner: owner!, member: member!, workspace: workspace! }
}

it("seeds Agro Machines Studio 2026 with late, waiting, setup and closed teams", async () => {
  const { owner, member, workspace } = await ids()

  const overview = await readTeamOverview({
    ctx: { database, actor: owner.id },
    input: { workspaceId: workspace.id },
  })

  expect(teamCountsText(overview.counts)).toBe(
    "3 teams, 1 late, 2 waiting for approval"
  )
  expect(overview.rows.map(({ code }) => code)).toEqual([
    OVERVIEW_LATE_PROJECT,
    OVERVIEW_WAITING_PROJECT,
    OVERVIEW_SETUP_PROJECT,
  ])

  const [late, waiting, setup] = overview.rows

  expect(late).toMatchObject({
    title: "Cassava Grater with Safety Interlock",
    canOpen: false,
    leader: "Efua Asante",
    supervisor: "Dr. K. Mensah-Bonsu",
    state: "ready",
    phase: { number: 1, state: "open" },
    nextDate: { phase: 1, isLate: true, lateCount: 1 },
    waiting: [],
  })

  expect(waiting).toMatchObject({
    title: "Palm Kernel Cracker",
    canOpen: true,
    leader: "Selorm Agbeko",
    supervisor: "Dr. K. Mensah-Bonsu",
    state: "ready",
    phase: { number: 1, state: "in_review" },
    nextDate: { phase: 1, isLate: false, lateCount: 0 },
    waiting: [
      {
        what: "P1 Brief and specifications",
        waited: "3 working days",
        forWhom: "supervisor",
      },
    ],
  })

  expect(setup).toMatchObject({
    title: "Pedal Maize Sheller",
    canOpen: false,
    leader: "Kojo Antwi",
    supervisor: "Dr. K. Mensah-Bonsu",
    state: "setting_up",
    nextDate: undefined,
    waiting: [
      {
        what: "Calendar",
        waited: "1 working day",
        forWhom: "supervisor",
      },
    ],
  })

  const ended = await readTeamOverview({
    ctx: { database, actor: owner.id },
    input: { workspaceId: workspace.id, show: "ended" },
  })

  expect(ended.rows).toMatchObject([
    {
      code: OVERVIEW_CLOSED_PROJECT,
      title: "Groundnut Roaster",
      canOpen: false,
      leader: "Efua Asante",
      state: "closed",
    },
  ])

  // Owning the workspace does not open Cassava Grater.
  await expect(
    openProject({
      ctx: { database, actor: owner.id },
      input: { projectId: late!.id },
    })
  ).rejects.toMatchObject({ code: "NOT_FOUND" })

  // A non-owner member is refused.
  await expect(
    readTeamOverview({
      ctx: { database, actor: member.id },
      input: { workspaceId: workspace.id },
    })
  ).rejects.toMatchObject({ code: "FORBIDDEN" })
})

it("sends no email and changes nothing when seeded again", async () => {
  const snapshot = async () => ({
    projects: await database
      .select({
        requestId: projects.requestId,
        name: projects.name,
        status: projects.status,
      })
      .from(projects)
      .orderBy(asc(projects.requestId)),
    emails: (await database.select().from(emailLog)).length,
    told: (await database.select().from(notifications)).length,
  })

  const before = await snapshot()

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
})
