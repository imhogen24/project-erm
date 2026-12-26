import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  notifications,
  personProfiles,
  personProjectRoles,
  phaseSubmissions,
  supervisorRequests,
} from "@/db/schema"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { countReviews, listReviews } from "./read-reviews"
import { createReviewWorld, refused, type Team } from "./testing"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

// A Tuesday, before NOW, which is a Thursday.
const TUESDAY = new Date("2026-12-08T10:00:00Z")

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const list = (actor = team.lecturer, now = NOW) =>
  listReviews({ ctx: ctx(actor), now })

const count = (actor = team.lecturer) => countReviews({ ctx: ctx(actor) })

// Another team of the same supervisor.
async function secondTeam(submittedAt: Date): Promise<Team> {
  await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

  const id = await world.start(team.kwaku, team.workspace, { title: "Grater" })
  const second = { ...team, id }

  await world.join(id, team.kwaku, team.esi, ["DE"])
  await world.join(id, team.kwaku, team.abena, ["AN"])
  await world.makeReady(id, team.kwaku, team.lecturer)
  await world.submitted(second, submittedAt)

  return second
}

describe("the phases to review", () => {
  it("lists what waits from every team, the oldest submission first", async () => {
    await world.submitted(team)
    await secondTeam(TUESDAY)

    const { waiting, decided } = await list()

    expect(
      waiting.map(({ project, phase, waited, submittedBy, targetDate }) => [
        project.name,
        phase.gate,
        waited,
        submittedBy,
        targetDate,
      ])
    ).toEqual([
      ["Grater", "AG-1", "2 working days", "Kwaku Boateng", "2027-01-15"],
      ["Peeler", "AG-1", "Today", "Kwaku Boateng", "2027-01-15"],
    ])
    expect(decided).toEqual([])
    expect(await count()).toEqual({ supervises: true, waiting: 2 })
  })

  it("marks a target date only once it has passed", async () => {
    await world.submitted(team)

    const isLate = async (day: string) =>
      (await list(team.lecturer, new Date(`${day}T12:00:00Z`))).waiting[0]!
        .isLate

    expect(await isLate("2027-01-15")).toBe(false)
    expect(await isLate("2027-01-16")).toBe(true)
  })

  it("moves one to Decided, the newest first and 20 at most", async () => {
    await world.submitted(team)

    const second = await secondTeam(TUESDAY)

    await world.approve(team, team.lecturer)
    await world.sendBack(
      second,
      team.lecturer,
      "Again",
      new Date(NOW.getTime() + 1000)
    )

    const { waiting, decided } = await list()

    expect(waiting).toEqual([])
    expect(
      decided.map(({ project, decision }) => [project.name, decision])
    ).toEqual([
      ["Grater", "sent_back"],
      ["Peeler", "approved"],
    ])
    expect(await count()).toEqual({ supervises: true, waiting: 0 })

    await database.insert(phaseSubmissions).values(
      Array.from({ length: 25 }, (_, index) => ({
        projectId: second.id,
        workbook: "02A" as const,
        submittedBy: team.kwaku,
        submittedAt: TUESDAY,
        decision: "sent_back" as const,
        comment: `Round ${index}`,
        decidedBy: team.lecturer,
        decidedAt: TUESDAY,
        checkResults: [],
        limitValues: {},
      }))
    )

    expect((await list()).decided).toHaveLength(20)
  })

  it("is not there for a student, an observer, a mentor, IMHOGEN's staff or a stranger", async () => {
    await world.submitted(team)

    const observer = await world.addPerson("Observer", "o@x.example")
    const mentor = await world.addPerson("Mentor", "m@x.example")

    await database.insert(personProjectRoles).values([
      { projectId: team.id, personId: observer, role: "Observer" },
      { projectId: team.id, personId: mentor, role: "Mentor" },
    ])

    for (const actor of [team.kwaku, observer, mentor, team.ama, team.yaw]) {
      expect(await refused(list(actor))).toBe("Page not found")
      expect(await count(actor)).toEqual({ supervises: false, waiting: 0 })
    }
  })

  it("opens for a supervisor who is not confirmed, with nothing to decide", async () => {
    await world.submitted(team)
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))

    expect((await list()).waiting).toEqual([])
    expect(await count()).toEqual({ supervises: true, waiting: 0 })
  })

  it("has nothing for a supervisor who became a student", async () => {
    await world.submitted(team)
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))

    expect((await list()).waiting).toEqual([])
  })

  it("leaves out a project that is closed, and its bell line is read", async () => {
    await world.submitted(team)
    await secondTeam(TUESDAY)

    const unread = async () =>
      (
        await database
          .select()
          .from(notifications)
          .where(eq(notifications.kind, "phase_submitted"))
      )
        .filter(({ readAt }) => readAt === null)
        .map(({ projectId }) => projectId)

    expect(await unread()).toHaveLength(2)
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    expect((await list()).waiting.map(({ project }) => project.name)).toEqual([
      "Grater",
    ])
    expect(await count()).toEqual({ supervises: true, waiting: 1 })
    expect(await unread()).not.toContain(team.id)
    expect(await unread()).toHaveLength(1)
    expect(await world.phaseState(team)).toBe("in_review")
  })
})
