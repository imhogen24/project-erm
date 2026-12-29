import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import {
  ASSY_TREE,
  BUILD_SAFETY,
  EDDMS_QA,
  MASTER_BOM,
  PROTO_KIT,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import "@/lib/tools"
import { readScreenAi } from "@/server/ai-check/read-box"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  DEAR_KITS,
  LEAKING_CHUTE,
  OLD_DRAWINGS,
  workshopAiSample,
} from "./rdp-491"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([workshopAiSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function boxFor(
  requestId: string,
  toolId: string,
  email: string,
  roles: ("PL" | "SUP")[]
) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return readScreenAi(database, {
    projectId: project!.id,
    toolId,
    actor: person!.id,
    roles,
    isPhaseOpen: true,
    isProjectActive: true,
  })
}

const lead = "workshop.lead@university.example"

it("seeds all five screens with the expected waiting counts and keeps Assy Tree without a button", async () => {
  const bom = await boxFor(OLD_DRAWINGS, MASTER_BOM, lead, ["PL"])
  const tree = await boxFor(OLD_DRAWINGS, ASSY_TREE, lead, ["PL"])
  const qa = await boxFor(OLD_DRAWINGS, EDDMS_QA, lead, ["PL"])
  const kit = await boxFor(DEAR_KITS, PROTO_KIT, lead, ["PL"])
  const safety = await boxFor(DEAR_KITS, BUILD_SAFETY, lead, ["PL"])
  const tests = await boxFor(LEAKING_CHUTE, TEST_VS_SPEC, lead, ["PL"])

  expect(bom).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
  expect(bom.stored).toHaveLength(2)

  expect(tree).toMatchObject({ mayAsk: false, maySee: false, mayDecide: false })
  expect(tree.stored).toEqual([])

  expect(qa).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
  expect(qa.stored).toHaveLength(3)

  expect(kit).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
  expect(kit.stored).toHaveLength(3)

  expect(safety).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
  expect(safety.stored).toHaveLength(2)

  expect(tests).toMatchObject({ mayAsk: true, maySee: true, mayDecide: true })
  expect(tests.stored).toHaveLength(3)
})

it("lets the supervisor read the boxes without buttons", async () => {
  const sup = await boxFor(LEAKING_CHUTE, TEST_VS_SPEC, mensahBonsu.email, [
    "SUP",
  ])

  expect(sup).toMatchObject({ mayAsk: false, maySee: true, mayDecide: false })
  expect(sup.stored).toHaveLength(3)
})

it("stays the same when seeded again", async () => {
  const before = await boxFor(DEAR_KITS, PROTO_KIT, lead, ["PL"])

  await seed(testDatabaseUrl(), all)

  const after = await boxFor(DEAR_KITS, PROTO_KIT, lead, ["PL"])

  expect(after).toEqual(before)
})
