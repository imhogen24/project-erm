import { count, inArray } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"

import {
  auditLog,
  emailLog,
  phaseSubmissions,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { TAG_PARITY } from "@/lib/tool-id"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  closingLines,
  IMPROVED_LINE_PROJECT,
  NEW_LINE_PROJECT,
  sampleTagParity,
} from "./rdp-452"

vi.setConfig({ testTimeout: 120_000 })

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

it("seeds both lines with every earlier phase approved and P8 open, and changes nothing and writes to nobody the second time", async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const all = withSamples([closingLines])

  await seed(testDatabaseUrl(), all)

  const made = await database
    .select()
    .from(projects)
    .where(
      inArray(projects.requestId, [NEW_LINE_PROJECT, IMPROVED_LINE_PROJECT])
    )
    .orderBy(projects.requestId)

  expect(made.map(({ name, serviceTrack }) => [name, serviceTrack])).toEqual([
    ["Cassava Flour Line Ready to Close", "AC-PR-B"],
    ["Improved Cassava Line Ready to Close", "AC-PR-A"],
  ])

  const [line, improved] = made
  const ids = made.map(({ id }) => id)

  const phases = await database
    .select()
    .from(projectPhases)
    .where(inArray(projectPhases.projectId, ids))
    .orderBy(projectPhases.workbook)

  const statesOf = (projectId: string) =>
    phases
      .filter((phase) => phase.projectId === projectId)
      .map(({ workbook, state }) => `${workbook} ${state}`)

  expect(statesOf(line!.id)).toEqual([
    "03C approved",
    "03D approved",
    "03E approved",
    "03F approved",
    "03G approved",
    "03H open",
  ])
  expect(statesOf(improved!.id)).toEqual([
    "03A approved",
    "03B approved",
    "03F approved",
    "03G approved",
    "03H open",
  ])

  const records = () =>
    database
      .select()
      .from(toolRecords)
      .where(inArray(toolRecords.projectId, ids))
      .orderBy(toolRecords.id)

  const first = await records()
  const answered = first.filter(({ toolId }) => toolId === TAG_PARITY)

  expect(answered).toMatchObject([
    { projectId: line!.id, state: "draft", payload: sampleTagParity },
  ])

  const totals = async () => {
    const counts = []

    for (const table of [auditLog, phaseSubmissions, emailLog]) {
      counts.push((await database.select({ rows: count() }).from(table))[0])
    }

    return counts
  }

  const before = await totals()

  await seed(testDatabaseUrl(), all)

  expect(await records()).toEqual(first)
  expect(await totals()).toEqual(before)
})
