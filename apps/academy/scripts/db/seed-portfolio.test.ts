import { asc, eq, inArray } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  auditLog,
  notifications,
  people,
  personProjectRoles,
  portfolioNames,
  portfolioPictures,
  portfolios,
  templateConsents,
  projectCalendars,
  projectDetails,
  projectInvitations,
  projects,
  supervisorRequests,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readPublicPortfolio } from "@/server/portfolio/public-portfolio"

import { withSamples } from "./all-samples"
import { seed } from "./seed-users"
import {
  finalApprovalSample,
  FINISHED_PROJECT,
  FOOT_PEDAL_PROJECT,
  portfolioLead,
  portfolioMember,
} from "./samples/rdp-410"
import { SAMPLE_PORTFOLIO } from "./sample-portfolio"

vi.setConfig({ testTimeout: 90_000 })

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const all = withSamples([finalApprovalSample])

const projectOf = async (requestId: string) =>
  (
    await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, requestId))
  )[0]!

it("shows the finished sample project to anyone at its fixed address, and a second run changes nothing", async () => {
  await seed(testDatabaseUrl(), all)

  const shown = await readPublicPortfolio({
    database,
    viewer: undefined,
    code: SAMPLE_PORTFOLIO.code,
  })

  expect(shown).toMatchObject({
    isPrivate: false,
    title: "Cassava Grater with Safety Guard",
    route: "Product design",
    finishedOn: "2026-12-21",
    where: "Mechanical, KNUST",
    about: SAMPLE_PORTFOLIO.about,
    pictures: [{ caption: SAMPLE_PORTFOLIO.picture.caption }],
    students: 2,
    team: [
      {
        name: "Adjoa Sarpong",
        roles: [
          "Project Lead",
          "Design Lead",
          "Analysis & Simulation Engineer",
        ],
      },
    ],
    supervisor: "Dr. K. Mensah-Bonsu",
  })
  expect(shown.phases).toHaveLength(7)
  expect(
    shown.phases.every(({ result, day }) => result === "approved" && day)
  ).toBe(true)
  expect(JSON.stringify(shown)).not.toContain("Kojo")

  const project = await projectOf(FINISHED_PROJECT)

  const snapshot = async () => ({
    portfolio: await database.select().from(portfolios),
    pictures: await database.select().from(portfolioPictures),
    names: await database
      .select()
      .from(portfolioNames)
      .orderBy(asc(portfolioNames.personId)),
    reuse: await database.select().from(templateConsents),
    lines: await database.$count(auditLog, eq(auditLog.projectId, project.id)),
    bells: await database.$count(
      notifications,
      eq(notifications.projectId, project.id)
    ),
  })

  const before = await snapshot()

  expect(before.portfolio).toHaveLength(1)
  // Adjoa agreed to the reuse, and Kojo did not.
  expect(before.reuse).toHaveLength(1)

  await seed(testDatabaseUrl(), all)
  expect(await snapshot()).toEqual(before)
})

it("finishes a waiting project that an earlier run left half made", async () => {
  // As a run that failed after its first step left it.
  const withoutMore = { ...all, more: [] }

  await seed(testDatabaseUrl(), withoutMore)

  const [half] = await database
    .insert(projects)
    .values({
      requestId: FOOT_PEDAL_PROJECT,
      name: "Cassava Grater with Foot Pedal",
      serviceTrack: "AC-PD",
    })
    .returning()

  const team = await database
    .select({ id: people.id, email: people.email })
    .from(people)
    .where(
      inArray(people.email, [
        portfolioLead.email,
        portfolioMember.email,
        "supervisor.cl3@university.example",
      ])
    )

  const idOf = (email: string) => team.find((each) => each.email === email)!.id

  await database.insert(personProjectRoles).values([
    { projectId: half!.id, personId: idOf(portfolioLead.email), role: "PL" },
    { projectId: half!.id, personId: idOf(portfolioLead.email), role: "DE" },
    { projectId: half!.id, personId: idOf(portfolioLead.email), role: "AN" },
    { projectId: half!.id, personId: idOf(portfolioMember.email), role: "CA" },
    { projectId: half!.id, personId: idOf(portfolioMember.email), role: "TE" },
    {
      projectId: half!.id,
      personId: idOf("supervisor.cl3@university.example"),
      role: "SUP",
    },
  ])

  await seed(testDatabaseUrl(), all)

  const count = async () => ({
    details: await database.$count(
      projectDetails,
      eq(projectDetails.projectId, half!.id)
    ),
    invitations: await database.$count(
      projectInvitations,
      eq(projectInvitations.projectId, half!.id)
    ),
    requests: await database.$count(
      supervisorRequests,
      eq(supervisorRequests.projectId, half!.id)
    ),
    calendars: await database.$count(
      projectCalendars,
      eq(projectCalendars.projectId, half!.id)
    ),
  })

  expect(await count()).toEqual({
    details: 1,
    invitations: 2,
    requests: 1,
    calendars: 1,
  })
})
