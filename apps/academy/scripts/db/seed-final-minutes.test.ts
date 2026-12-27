import { count, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  auditLog,
  meetingMinutes,
  notifications,
  people,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { listItems } from "@/server/minutes/list-items"
import { minutesContent } from "@/server/pdf/minutes-pdf"

import { withSamples } from "./all-samples"
import { seedFinalMinutes } from "./seed-final-minutes"
import { seed } from "./seed-users"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

const idOf = async (email: string) =>
  (await database.select().from(people).where(eq(people.email, email)))[0]!.id

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([]))
})

afterAll(async () => {
  await database.pool.end()
})

const madeOn = async (requestId: string) => {
  const [found] = await database
    .select({ minutes: meetingMinutes })
    .from(meetingMinutes)
    .innerJoin(projects, eq(projects.id, meetingMinutes.projectId))
    .where(eq(projects.requestId, requestId))

  return found!.minutes
}

it("are one approved review without a watermark and one that waits with it", async () => {
  const approved = await madeOn("IGA-2026-007")
  const waits = await madeOn("IGA-2026-009")
  const abena = await idOf("cad.specialist@university.example")
  const kojo = await idOf("test.engineer@university.example")

  const pdfOf = (actor: string, minutesId: string) =>
    minutesContent({ ctx: { database, actor }, input: { minutesId } })

  const first = await pdfOf(abena, approved.id)
  const second = await pdfOf(kojo, waits.id)

  expect(approved).toMatchObject({
    title: "AG-1 Technical Gate Review",
    state: "approved",
    finalizedBy: abena,
    approvedBy: await idOf("supervisor.cl3@university.example"),
  })
  expect(first.content.state).toMatch(/^Approved/)
  expect(first.look.watermark).toBeUndefined()
  expect(second.content.state).toMatch(/^Finalized/)
  expect(second.look.watermark).toBeDefined()

  const { items } = await listItems({
    ctx: { database, actor: kojo },
    input: { projectId: waits.projectId },
  })

  expect(
    items.map(({ id, priority, status }) => [id, priority, status])
  ).toEqual([
    ["ACT-01", "High", "Open"],
    ["ACT-02", "Medium", "In progress"],
  ])
})

it("are written once", async () => {
  const lines = async () => [
    await database.select({ lines: count() }).from(auditLog),
    await database.select({ lines: count() }).from(notifications),
    await database.select({ lines: count() }).from(meetingMinutes),
  ]

  const before = await lines()

  await seedFinalMinutes(database, idOf)
  expect(await lines()).toEqual(before)
})
