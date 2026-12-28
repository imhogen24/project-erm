import { asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  people,
  personProjectRoles,
  projectLimits,
  projectPhases,
  projects,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import { PARITY_INDEX, PORTFOLIO_LOCK } from "@/lib/tool-id"
import { readPhase } from "@/server/phases/read-phase"
import { readShownScreen } from "@/server/phases/shown-screen"
import { readThesisReview } from "@/server/thesis/read-review"
import {
  EXPLAINED,
  PARITY_NOT_VERIFIED,
  PASS,
  PENDING,
  SHOWN,
  TO_EXPLAIN,
  VERIFIED,
} from "@/workbooks/02G/parity-tables"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import {
  CLOSING_PROJECT,
  closingLead,
  closingMember,
  closingSample,
} from "./rdp-445"

vi.setConfig({ testTimeout: 120_000 })

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

const all = withSamples([closingSample])

it("seeds Cassava Peeler Ready to Close with P1 to P6 approved and P7.1 ready, once", async () => {
  await seed(testDatabaseUrl(), all)

  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, CLOSING_PROJECT))

  expect(project).toMatchObject({
    name: "Cassava Peeler Ready to Close",
    serviceTrack: "AC-PD",
    status: "active",
  })

  const projectId = project!.id

  const [efua] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, closingLead.email))

  const [yaw] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, closingMember.email))

  const roles = await database
    .select({
      personId: personProjectRoles.personId,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .where(eq(personProjectRoles.projectId, projectId))

  expect(
    roles
      .filter(({ personId }) => personId === efua!.id)
      .map(({ role }) => role)
      .toSorted()
  ).toEqual(["AN", "DE", "PL"])
  expect(
    roles
      .filter(({ personId }) => personId === yaw!.id)
      .map(({ role }) => role)
      .toSorted()
  ).toEqual(["CA", "TE"])

  const phases = await database
    .select({ workbook: projectPhases.workbook, state: projectPhases.state })
    .from(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .orderBy(asc(projectPhases.workbook))

  expect(phases).toEqual([
    { workbook: "02A", state: "approved" },
    { workbook: "02B", state: "approved" },
    { workbook: "02C", state: "approved" },
    { workbook: "02D", state: "approved" },
    { workbook: "02E", state: "approved" },
    { workbook: "02F", state: "approved" },
    { workbook: "02G", state: "open" },
  ])

  const limits = await database
    .select({ limit: projectLimits.limit, value: projectLimits.value })
    .from(projectLimits)
    .where(eq(projectLimits.projectId, projectId))
    .orderBy(asc(projectLimits.limit))

  expect(limits.map(({ limit, value }) => [limit, Number(value)])).toEqual([
    ["budget_cap", 4200],
    ["max_dry_mass", 65],
    ["prototype_budget_cap", 4500],
  ])

  const shown = await readShownScreen({
    ctx: { database, actor: efua!.id },
    input: { projectId, toolId: PARITY_INDEX },
  })

  expect(shown).toBeDefined()
  expect(
    tableOf(shown!.worked, "deliverables").map(({ version, status }) => [
      version,
      status,
    ])
  ).toEqual(Array.from({ length: 6 }, () => ["1", VERIFIED]))

  const specs = tableOf(shown!.worked, "specifications")

  expect(specs).toHaveLength(23)
  expect(specs.find(({ id }) => id === "DS-001")).toMatchObject({
    shownBy: "TST-02 Pass",
    state: SHOWN,
  })
  expect(specs.find(({ id }) => id === "DS-003")).toMatchObject({
    state: EXPLAINED,
  })
  expect(specs.find(({ id }) => id === "DS-021")).toMatchObject({
    shownBy: "-",
    state: TO_EXPLAIN,
  })

  expect(
    tableOf(shown!.worked, "audits").map(({ id, check, result }) => [
      id,
      check,
      result,
    ])
  ).toEqual([
    ["QA-01", PASS, PASS],
    ["QA-02", PASS, PASS],
    ["QA-03", PASS, PASS],
    ["QA-04", PASS, PASS],
    ["QA-05", PENDING, PENDING],
  ])
  expect(shown!.worked).toMatchObject({
    specsSettled: "22 of 23",
    specsNotMet: "0",
    phasesVerified: "6 of 6",
    auditsPassed: "4 of 5",
    brokenLinksCount: "0",
    parity: PARITY_NOT_VERIFIED,
  })

  const page = await readPhase({
    ctx: { database, actor: efua!.id },
    input: { projectId, workbook: "02G" },
  })

  expect(
    page.checks.slice(0, 3).map(({ id, found, problem }) => ({
      id,
      found,
      problem,
    }))
  ).toEqual([
    { id: "G-7.1", found: "6 of 6", problem: undefined },
    { id: "G-7.2", found: "22 of 23", problem: "To explain: DS-021." },
    { id: "G-7.3", found: "4 of 5", problem: "Not passed: QA-05." },
  ])
  expect(
    page.screens.find(({ toolId }) => toolId === PARITY_INDEX)?.wrong
  ).toBe(1)

  expect(
    page.checks.slice(3).map(({ id, found, problem }) => [id, found, problem])
  ).toEqual([
    ["G-7.4", "6 of 6", undefined],
    [
      "T-1",
      "6 / 10 approved",
      "Not approved yet: CH-07, CH-08, CH-09 and CH-10.",
    ],
    ["T-2", "2 open", "Still open: FB-03 and FB-04."],
  ])
  expect(page.releases.map(({ isChecked }) => isChecked)).toEqual([
    false,
    false,
    false,
    false,
    false,
  ])
  expect(page.signOffs.every(({ date }) => !date)).toBe(true)

  const lock = await readShownScreen({
    ctx: { database, actor: efua!.id },
    input: { projectId, toolId: PORTFOLIO_LOCK },
  })

  expect(
    tableOf(lock!.worked, "hours").map(({ variance, variancePercent }) => [
      variance,
      variancePercent,
    ])
  ).toEqual([
    ["+1.5", "+12.5%"],
    ["+1", "+7.1%"],
    ["-0.5", "-2.8%"],
    ["+3", "+18.8%"],
    ["-0.5", "-3.3%"],
    ["+2", "+10.5%"],
  ])
  expect(tableOf(lock!.worked, "hours")[4]!.planned).toBe(
    "CATK4, with P4: 44 h"
  )
  expect(lock!.worked).toMatchObject({
    estimatedHours: "94",
    actualHours: "100.5",
    varianceHours: "+6.5 h",
    variancePercent: "+6.9%",
    estimate: "Within 15%",
  })
  expect(
    tableOf(lock!.worked, "checklist").map(({ status }) => status)
  ).toEqual([
    "Done",
    "At final approval",
    "At final approval",
    "At final approval",
    "Optional",
  ])
  // The slides are named by their file.
  expect([...lock!.files.values()]).toContain("cassava-peeler-defence.pdf")

  const { chapters, feedback } = await readThesisReview({
    ctx: { database, actor: efua!.id },
    input: { projectId },
  })

  expect(chapters.map(({ reviewed }) => reviewed.review)).toEqual([
    ...Array.from({ length: 6 }, () => "approved"),
    ...Array.from({ length: 4 }, () => "waiting"),
  ])
  expect(feedback.map(({ code, status }) => [code, status]).toSorted()).toEqual(
    [
      ["FB-01", "closed"],
      ["FB-02", "closed"],
      ["FB-03", "answered"],
      ["FB-04", "open"],
    ]
  )

  // Seeding twice changes nothing.
  const before = shown!.values

  await seed(testDatabaseUrl(), all)

  const after = await readShownScreen({
    ctx: { database, actor: efua!.id },
    input: { projectId, toolId: PARITY_INDEX },
  })

  expect(after!.values).toEqual(before)
})
