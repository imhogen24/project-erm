import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projectDetails, projects, toolRecords } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import {
  CRITERIA_AND_WEIGHTS,
  NORMALIZED_MCDA,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SENSITIVITY_AND_GAPS,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import "@/lib/tools"
import { createFakeAi } from "@/server/ai/fake"
import { practiceHelper } from "@/server/ai/practice"
import { checkScreen } from "@/server/ai-check/check-screen"
import { dismissScreenAi } from "@/server/ai-check/dismiss"
import { readScreenAi } from "@/server/ai-check/read-box"
import { readPhase } from "@/server/phases/read-phase"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import { CLOSE_WINNER, choiceAiSample, UNREADY_BURNER } from "./rdp-494"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([choiceAiSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const LEAD = "choice.lead@university.example"

const idOfPerson = async (email: string) =>
  (
    await database
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, email))
  )[0]!.id

const idOfProject = async (requestId: string) =>
  (
    await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, requestId))
  )[0]!.id

const boxFor = async (
  requestId: string,
  toolId: string,
  email = LEAD,
  roles: ("PL" | "SUP")[] = ["PL"]
) =>
  readScreenAi(database, {
    projectId: await idOfProject(requestId),
    toolId,
    actor: await idOfPerson(email),
    roles,
    isPhaseOpen: true,
    isProjectActive: true,
  })

const asLead = async () => ({ database, actor: await idOfPerson(LEAD) })

const checksOf = async (requestId: string, workbook: "04D" | "04E") =>
  (
    await readPhase({
      ctx: await asLead(),
      input: { projectId: await idOfProject(requestId), workbook },
    })
  ).checks

const WAITING = [
  [CLOSE_WINNER, CRITERIA_AND_WEIGHTS, 1],
  [CLOSE_WINNER, TECH_REGISTRY, 2],
  [CLOSE_WINNER, SENSITIVITY_AND_GAPS, 1],
  [UNREADY_BURNER, SUBSYSTEMS_AND_TRL, 2],
  [UNREADY_BURNER, RISK_AND_GO_NO_GO, 2],
] as const

it.each(WAITING)(
  "has what waits in %s on %s, for the team and without buttons for the supervisor",
  async (requestId, toolId, count) => {
    const box = await boxFor(requestId, toolId)

    expect(box).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
    expect(box.stored).toHaveLength(count)

    const supervised = await boxFor(requestId, toolId, mensahBonsu.email, [
      "SUP",
    ])

    expect(supervised).toMatchObject({
      mayAsk: false,
      maySee: true,
      mayDecide: false,
    })
    expect(supervised.stored).toHaveLength(count)
  }
)

it.each([
  [CLOSE_WINNER, NORMALIZED_MCDA],
  [UNREADY_BURNER, REQS_AND_CONSTRAINTS],
  [UNREADY_BURNER, TRADE_STUDY_AND_SUPPLY],
])("has no helper in %s on %s", async (requestId, toolId) => {
  expect(await boxFor(requestId, toolId)).toMatchObject({
    mayAsk: false,
    maySee: false,
  })
})

it("keeps the winner of the scenarios robust, and CHK-04 passing", async () => {
  const checks = await checksOf(CLOSE_WINNER, "04D")

  expect(checks.find(({ id }) => id === "CHK-04")).toMatchObject({
    found: "Same winner in 3 of 3 scenarios",
  })
  expect(checks.filter(({ problem }) => problem !== undefined)).toEqual([])
})

it("stays the same when seeded again", async () => {
  const before = await Promise.all(
    WAITING.map(([requestId, toolId]) => boxFor(requestId, toolId))
  )

  await seed(testDatabaseUrl(), all)

  expect(
    await Promise.all(
      WAITING.map(([requestId, toolId]) => boxFor(requestId, toolId))
    )
  ).toEqual(before)
})

// From here on the tests change the sample.

it("sends no name of a person, the project or the workspace", async () => {
  const ctx = await asLead()
  const ai = createFakeAi()

  ai.answers({ suggestions: [], advice: [] })

  for (const [requestId, toolId] of WAITING) {
    await checkScreen({
      ctx,
      input: { projectId: await idOfProject(requestId), toolId },
      provider: ai.provider,
    })
  }

  expect(ai.sent).toHaveLength(WAITING.length)

  for (const { instructions, text } of ai.sent) {
    expect(`${instructions}\n${text}`).not.toMatch(
      /Esi|Amoako|Kwesi|Tawiah|Mensah|Close Winner|Unready Burner|Choice Studio|IGA-2026|@/
    )
    expect(text).not.toMatch(/owner|ALT-04 wins|Robust/i)
  }
})

it("gives one note for a careful plan with the practice helper, and changes no check or answer", async () => {
  const ctx = await asLead()
  const projectId = await idOfProject(UNREADY_BURNER)
  const at = { projectId, toolId: RISK_AND_GO_NO_GO }

  const ofRisks = and(
    eq(toolRecords.projectId, projectId),
    eq(toolRecords.toolId, RISK_AND_GO_NO_GO)
  )

  const payload = async () =>
    (
      await database
        .select({ payload: toolRecords.payload })
        .from(toolRecords)
        .where(ofRisks)
    )[0]!.payload

  const held = await payload()

  await database
    .update(toolRecords)
    .set({
      payload: {
        ...held,
        risks: tableOf(held, "risks").map((row) =>
          row.id === "RSK-04"
            ? { ...row, mitigation: "We will be careful" }
            : row
        ),
      },
    })
    .where(ofRisks)

  const answers = await payload()
  const checks = await checksOf(UNREADY_BURNER, "04E")
  const before = (await boxFor(UNREADY_BURNER, at.toolId)).stored

  await checkScreen({ ctx, input: at, provider: practiceHelper })

  const { stored } = await boxFor(UNREADY_BURNER, at.toolId)

  const isNew = (entry: (typeof stored)[number]) =>
    entry.entryKind === "note" && !before.some(({ id }) => id === entry.id)

  expect(stored.filter(isNew)).toMatchObject([
    { title: "Not an engineered plan", quote: "We will be careful" },
  ])

  for (const { id } of stored) {
    await dismissScreenAi({ ctx, input: { ...at, suggestionId: id } })
  }

  expect((await boxFor(UNREADY_BURNER, at.toolId)).stored).toEqual([])
  expect(await checksOf(UNREADY_BURNER, "04E")).toEqual(checks)
  expect(await payload()).toEqual(answers)
})

it("takes the button from a team on Capstone Pro", async () => {
  const ctx = await asLead()
  const projectId = await idOfProject(CLOSE_WINNER)

  const [details] = await database
    .select({ workspaceId: projectDetails.workspaceId })
    .from(projectDetails)
    .where(eq(projectDetails.projectId, projectId))

  await setWorkspacePlan({
    ctx,
    input: {
      workspaceId: details!.workspaceId,
      plan: "capstone_pro",
      endsOn: null,
    },
  })

  for (const [requestId, toolId] of WAITING) {
    expect(await boxFor(requestId, toolId)).toMatchObject({ mayAsk: false })
  }

  await expect(
    checkScreen({
      ctx,
      input: { projectId, toolId: TECH_REGISTRY },
      provider: practiceHelper,
    })
  ).rejects.toThrow()
})
