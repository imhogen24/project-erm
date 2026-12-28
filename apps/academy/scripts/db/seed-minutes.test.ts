import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { auditLog, meetingMinutes, people, projects } from "@/db/schema"
import { validateAgainst } from "@imhogen/engine/records/validate"
import { formOf } from "@/lib/minutes/forms"
import { listMinutes, readMinutes } from "@/server/minutes/read-minutes"
import { minutesSums } from "@/lib/minutes/form-sums"
import { minutesProblems } from "@/lib/minutes/problems"

import { withSamples } from "./all-samples"
import { daysAfter, seedMinutes, workingDayBefore } from "./seed-minutes"
import { seed } from "./seed-users"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([]))
})

afterAll(async () => {
  await database.pool.end()
})

const idOf = async (email: string) =>
  (await database.select().from(people).where(eq(people.email, email)))[0]!.id

it.each([
  ["a Tuesday", "2026-12-29", "2026-12-28"],
  ["a Monday", "2026-12-28", "2026-12-25"],
  ["a Sunday", "2026-12-27", "2026-12-25"],
  ["a Saturday", "2026-12-26", "2026-12-25"],
])("the working day before %s", (_name, day, before) => {
  expect(workingDayBefore(day)).toBe(before)
})

describe("the sample minutes", () => {
  it("are the sheet's blank page on P1 of IGA-2026-006", async () => {
    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-006"))

    const esi = await idOf("design.lead@university.example")
    const abena = await idOf("cad.specialist@university.example")
    const ctx = { database, actor: esi }
    const projectId = project!.id

    const { minutes, startsOn } = await listMinutes({
      ctx,
      input: { projectId },
    })

    expect(startsOn).toBe("02A")
    expect(minutes).toMatchObject([
      {
        title: "Ad-Hoc Workshop Session — Bearing Housing Tolerance Check",
        openTasks: 1,
      },
      { title: "Stakeholder Discovery — Cassava Processing Cooperative" },
    ])

    const { values, form } = await readMinutes({
      ctx,
      input: { projectId, minutesId: minutes[0]!.id },
    })

    const date = minutes[0]!.date!

    expect(values).toMatchObject({
      facilitator: esi,
      noteTaker: abena,
      attendance: [
        { attendance: "Present" },
        { attendance: "Present" },
        { attendance: "Excused", notes: "Not required for Blank Pad" },
      ],
      notes: [{ id: "PAD-01" }, { id: "PAD-02" }],
      parked: [{ id: "PRK-01", owner: abena, targetDate: daysAfter(date, 3) }],
      tasks: [{ id: "ACT-01", assignee: esi, dueDate: daysAfter(date, 1) }],
    })
    expect(minutesSums(form, values)).toMatchObject({
      present: "2 of 3 present",
      presentRate: "66.7%",
      topics: "2 topics",
      agendaTime: "30 min",
      closing: "Ready to close",
    })
    expect(minutesProblems(form, values)).toEqual([])
  })

  it("are the sheet's discovery on the same phase, with every answer filled in", async () => {
    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-006"))

    const esi = await idOf("design.lead@university.example")
    const abena = await idOf("cad.specialist@university.example")
    const input = { projectId: project!.id }
    const ctx = { database, actor: esi }
    const { minutes } = await listMinutes({ ctx, input })
    const { id, date } = minutes.find(({ title }) => title.startsWith("Stake"))!

    const { values, form, linkNames } = await readMinutes({
      ctx,
      input: { ...input, minutesId: id },
    })

    expect(values).toMatchObject({
      start: "09:00",
      end: "10:00",
      discussion: [15, 15, 15, 15].map((each, index) => ({
        id: `DSC-0${index + 1}`,
        minutes: each,
      })),
      attendance: [
        { name: esi, attendance: "Present" },
        { name: abena, attendance: "Present" },
        { attendance: "Excused", notes: "Async review via minutes" },
        { name: "Nana Adjei", attendance: "Present" },
      ],
      parked: [{ id: "PRK-01", targetDate: daysAfter(date!, 14) }],
      tasks: [
        { id: "ACT-01", assignee: esi, dueDate: daysAfter(date!, 3) },
        { id: "ACT-02", assignee: abena, dueDate: daysAfter(date!, 5) },
      ],
    })
    expect(Object.values(linkNames)).toEqual(["P1.6 · DS-001", "P1.3 · LP-002"])
    expect(minutesSums(form, values)).toMatchObject({
      present: "3 of 4 present",
      presentRate: "75.0%",
      topics: "4 topics",
      agendaTime: "60 min",
      agendaState: "Complete",
    })
    expect(minutesProblems(form, values)).toEqual([])

    // Without the app's own counts, which nobody sends.
    const answers = Object.fromEntries(
      Object.entries(values).filter(([key]) => !key.startsWith("last"))
    )

    expect(
      validateAgainst(formOf(form.code).definition, answers, {
        forSubmit: true,
      })
    ).toMatchObject({ ok: true })
  })

  it("are a huddle the mentor wrote for the association's project", async () => {
    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-011"))

    const mentor = await idOf("mentor@millworks.example")
    const ctx = { database, actor: mentor }
    const input = { projectId: project!.id }
    const { minutes } = await listMinutes({ ctx, input })

    expect(minutes).toHaveLength(1)

    const { values, form, canWrite, linkNames } = await readMinutes({
      ctx,
      input: { ...input, minutesId: minutes[0]!.id },
    })

    expect(canWrite).toBe(true)
    expect(form.code).toBe("MIN_TEAM_SYNC")
    expect(Object.values(linkNames)).toEqual(["PL, DE, AN — Adwoa Nyarko"])
    expect(values).toMatchObject({
      noteTaker: mentor,
      workstreams: [{ id: "SYN-01", syncStatus: "At Risk" }],
      parked: [{ id: "PRK-01", status: "Open" }],
    })
  })

  it("are written once", async () => {
    const all = async () => ({
      minutes: await database.select().from(meetingMinutes),
      audit: await database.$count(auditLog),
    })

    const before = await all()

    await seedMinutes(database, idOf)
    expect(await all()).toEqual(before)
  })
})
