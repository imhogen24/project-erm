import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import { people, projects } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { MESH_PARITY } from "@/lib/tool-id"
import "@/lib/tools"
import { readScreenAi } from "@/server/screen-ai/read-screen-ai"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import { coarseMeshSample } from "./rdp-489"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([coarseMeshSample])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function meshWarningsFor(email: string, roles: ("PL" | "SUP")[]) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, "IGA-2026-489"))

  return readScreenAi(database, {
    projectId: project!.id,
    toolId: MESH_PARITY,
    actor: person!.id,
    roles,
    isPhaseOpen: true,
    isProjectActive: true,
  })
}

const lead = () => meshWarningsFor("mesh.lead@university.example", ["PL"])

it("seeds Mesh & Parity with two waiting warnings and advice", async () => {
  const view = await lead()

  expect(view).toMatchObject({
    maySee: true,
    mayDecide: true,
    mayAsk: true,
  })

  expect(
    view.stored.map((entry) =>
      entry.entryKind === "warning"
        ? {
            key: entry.warningKey,
            sentence: entry.sentence,
            advice: entry.advice,
          }
        : null
    )
  ).toEqual([
    {
      key: "MSH-05",
      sentence: "MSH-05 changes by 7.656%. The limit is below 5%.",
      advice:
        "Refine the mesh around the mounts of the guard, and run both meshes again.",
    },
    {
      key: "PAR-02",
      sentence: "PAR-02 is 13.302% from MM-6. The limit is 5%.",
      advice:
        "MM-6 is a beam held at both ends. Check that SIM-04 holds the frame in the same way.",
    },
  ])
})

it("lets the supervisor read them without buttons", async () => {
  const sup = await meshWarningsFor(mensahBonsu.email, ["SUP"])

  expect(sup).toMatchObject({
    maySee: true,
    mayDecide: false,
    mayAsk: false,
  })
  expect(sup.stored).toHaveLength(2)
})

it("stays the same when seeded again", async () => {
  const first = await lead()

  await seed(testDatabaseUrl(), all)
  expect(await lead()).toEqual(first)
})
