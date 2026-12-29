import { asc, eq, inArray } from "drizzle-orm"
import { afterAll, expect, it, vi } from "vitest"

import {
  chapterReviews,
  defenceFeedback,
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
import "@/lib/tools"
import { tableOf } from "@/lib/gate"
import { mentionsId, PASS, PENDING } from "@/lib/phase-audit"
import { RESEARCH_PARITY, RESEARCH_VAULT } from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"
import { readShownScreen } from "@/server/phases/shown-screen"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  CLOSING_PROJECT,
  closingLead,
  closingResearch,
  DISPROVED_PROJECT,
  DISPROVED_REASON,
} from "./rdp-457"

vi.setConfig({ testTimeout: 240_000, hookTimeout: 60_000 })

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

it("seeds both projects up to their last phase, and changes nothing and writes to nobody the second time", async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)

  const all = withSamples([closingResearch])

  await seed(testDatabaseUrl(), all)

  const made = await database
    .select({ id: projects.id, requestId: projects.requestId })
    .from(projects)
    .where(inArray(projects.requestId, [CLOSING_PROJECT, DISPROVED_PROJECT]))

  const idOf = (requestId: string) =>
    made.find((each) => each.requestId === requestId)!.id

  const ids = made.map(({ id }) => id)
  const closing = idOf(CLOSING_PROJECT)
  const disproved = idOf(DISPROVED_PROJECT)

  const everything = async () => ({
    phases: await database
      .select()
      .from(projectPhases)
      .where(inArray(projectPhases.projectId, ids))
      .orderBy(asc(projectPhases.projectId), asc(projectPhases.workbook)),
    records: await database
      .select()
      .from(toolRecords)
      .where(inArray(toolRecords.projectId, ids))
      .orderBy(asc(toolRecords.id)),
    submissions: await database
      .select()
      .from(phaseSubmissions)
      .where(inArray(phaseSubmissions.projectId, ids))
      .orderBy(asc(phaseSubmissions.id)),
    reviews: await database
      .select()
      .from(chapterReviews)
      .where(inArray(chapterReviews.projectId, ids))
      .orderBy(asc(chapterReviews.toolId), asc(chapterReviews.number)),
    feedback: await database
      .select()
      .from(defenceFeedback)
      .where(inArray(defenceFeedback.projectId, ids))
      .orderBy(asc(defenceFeedback.id)),
    // Each through a transport that sends nothing.
    emails: await database.$count(emailLog),
  })

  const first = await everything()

  const statesOf = (projectId: string) =>
    first.phases
      .filter((phase) => phase.projectId === projectId)
      .map(({ workbook, state }) => `${workbook} ${state}`)

  const upToP6 = ["04A", "04B", "04C", "04D", "04E", "04F"].map(
    (workbook) => `${workbook} approved`
  )

  expect(statesOf(closing)).toEqual([...upToP6, "04G approved", "04H open"])
  expect(statesOf(disproved)).toEqual([...upToP6, "04H open"])
  expect(
    first.submissions
      .filter(({ isThesisOnly }) => isThesisOnly)
      .map(({ projectId, workbook, result, thesisOnlyReason }) => [
        projectId,
        workbook,
        result,
        thesisOnlyReason,
      ])
  ).toEqual([[disproved, "04F", "disproved", DISPROVED_REASON]])
  expect(
    first.records.some(
      ({ projectId, toolId }) =>
        projectId === disproved && toolId === RESEARCH_PARITY
    )
  ).toBe(false)

  const [leader] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, closingLead.email))

  const ctx = { database, actor: leader!.id }

  const { worked } = (await readShownScreen({
    ctx,
    input: { projectId: closing, toolId: RESEARCH_PARITY },
  }))!

  const audits = tableOf(worked, "audits")

  expect(audits.map(({ result }) => result)).toEqual([
    PASS,
    PASS,
    PASS,
    PASS,
    PENDING,
  ])
  // Every open point the app finds is explained.
  expect(audits[3]!.openPoints).toBe("No rig criterion names: GAP-F04.")
  expect(mentionsId(String(audits[3]!.explanation), "GAP-F04")).toBe(true)

  const phase = await readPhase({
    ctx,
    input: { projectId: closing, workbook: "04H" },
  })

  expect(
    phase.checks
      .slice(0, 6)
      .map(({ id, found, problem }) => [id, found, !problem])
  ).toEqual([
    ["G-8.1", "7 of 7", true],
    ["G-8.2", "4 of 5", false],
    ["G-8.3", "2 of 3", false],
    ["G-8.4", "7 of 7", true],
    ["T-1", "6 / 10 approved", false],
    ["T-2", "1 open", false],
  ])
  expect(
    phase.screens.flatMap(({ toolId, wrong }) => (wrong > 0 ? [toolId] : []))
  ).toEqual([])

  expect(phase.releases.map(({ isChecked }) => isChecked)).toEqual([
    false,
    false,
    false,
    false,
  ])
  expect(phase.signOffs.some(({ date }) => date)).toBe(false)
  expect(
    first.records.some(
      ({ projectId, toolId }) =>
        projectId === disproved && toolId === RESEARCH_VAULT
    )
  ).toBe(false)

  await seed(testDatabaseUrl(), all)
  expect(await everything()).toEqual(first)
})
