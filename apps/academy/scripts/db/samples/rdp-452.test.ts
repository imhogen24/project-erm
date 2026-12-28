import { createFakeTransport } from "@imhogen/engine/email"
import { count, eq, inArray } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"

import {
  auditLog,
  emailLog,
  people,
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
import { tableOf } from "@/lib/gate"
import { TAG_PARITY, toolIdOf, VAULT_LOCK } from "@/lib/tool-id"
import { resultsOfProject } from "@/server/linked/project-results"
import { readPhase } from "@/server/phases/read-phase"
import { readShownScreen } from "@/server/phases/shown-screen"
import { readThesisReview } from "@/server/thesis/read-review"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  closingLines,
  IMPROVED_LINE_PROJECT,
  NEW_LINE_PROJECT,
  newLineLead,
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

  const leads = async (email: string) => {
    const [person] = await database
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, email))

    return { database, actor: person!.id, transport: createFakeTransport() }
  }

  const team = await leads(newLineLead.email)
  const input = { projectId: line!.id }

  // P8.3 of the new line, with the hours of the sheet.
  const { worked } = (await readShownScreen({
    ctx: team,
    input: { ...input, toolId: VAULT_LOCK },
  }))!

  expect(worked).toMatchObject({
    estimatedHours: "101",
    actualHours: "99.5",
    varianceHours: "-1.5 h",
    variancePercent: "-1.5%",
    estimate: "Within 10%",
  })
  expect(
    tableOf(worked, "customMachines").map(({ machine, status }) => [
      machine,
      status,
    ])
  ).toEqual([
    ["EQ-02", "Linked"],
    ["EQ-05", "Waiting list"],
    ["EQ-07", "Waiting list"],
  ])

  // Its phase, where only the chapters, the audit and the people are left.
  const phase = await readPhase({
    ctx: team,
    input: { ...input, workbook: "03H" },
  })

  expect(phase.checks.map(({ id, problem }) => [id, !problem])).toEqual([
    ["G-8.1", true],
    ["G-8.2", false],
    ["G-8.3", true],
    ["T-1", false],
    ["T-2", false],
  ])
  expect(phase.releases.map(({ isChecked }) => isChecked)).toEqual([
    false,
    false,
    false,
  ])
  expect(phase.signOffs.every(({ date }) => !date)).toBe(true)
  expect(
    phase.screens.flatMap(({ toolId, wrong }) => (wrong > 0 ? [toolId] : []))
  ).toEqual([])

  const thesis = await readThesisReview({ ctx: team, input })

  expect(thesis.chapters.map(({ reviewed }) => reviewed.review)).toEqual([
    ...Array.from({ length: 6 }, () => "approved"),
    ...Array.from({ length: 4 }, () => "waiting"),
  ])
  expect(
    thesis.feedback
      .toSorted((one, other) => one.number - other.number)
      .map(({ status }) => status)
  ).toEqual(["closed", "closed", "answered", "open"])

  const cover = first.find(
    ({ projectId, toolId }) =>
      projectId === line!.id && toolId === toolIdOf("03H", "CH-01")
  )

  expect(Object.keys(cover!.payload)).toEqual(
    expect.arrayContaining(["cover", "secondPicture"])
  )

  // The existing line keeps P8.3 empty, and its machine waits.
  expect(
    first.some(
      ({ projectId, toolId }) =>
        projectId === improved!.id && toolId === VAULT_LOCK
    )
  ).toBe(false)
  expect(
    (await resultsOfProject(database, improved!)).map(({ result, status }) => [
      result.name,
      status,
    ])
  ).toEqual([["Abrasive Drum Peeler", "waiting"]])

  const totals = async () => {
    const counts = []

    for (const table of [auditLog, phaseSubmissions, emailLog, projects]) {
      counts.push((await database.select({ rows: count() }).from(table))[0])
    }

    return counts
  }

  const before = await totals()

  await seed(testDatabaseUrl(), all)

  expect(await records()).toEqual(first)
  expect(await totals()).toEqual(before)
})
