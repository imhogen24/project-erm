import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { auditLog, meetingMinutes, people, projects } from "@/db/schema"
import { listMinutes, readMinutes } from "@/server/minutes/read-minutes"
import { minutesProblems } from "@/lib/minutes/problems"
import { minutesSums } from "@/lib/minutes/sums"

import { daysAfter, seedMinutes, workingDayBefore } from "./seed-minutes"
import { seed } from "./seed-users"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl())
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
