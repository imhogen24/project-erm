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
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  ORGANS,
  VV_CHARTER,
} from "@/lib/tool-id"
import "@/lib/tools"
import { readScreenAi } from "@/server/ai-check/read-box"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import { strengthStudioSample } from "./rdp-490"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([strengthStudioSample])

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
  email = "strength.lead@university.example",
  roles: ("PL" | "SUP")[] = ["PL"]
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

it("seeds all six screens with the expected waiting warnings and notes", async () => {
  // 1. Organ & Topology (1)
  const organsBox = await boxFor("IGA-2026-490", ORGANS)

  expect(organsBox).toMatchObject({
    maySee: true,
    mayDecide: true,
    mayAsk: true,
  })
  expect(organsBox.stored).toHaveLength(1)
  expect(organsBox.stored[0]).toMatchObject({
    entryKind: "note",
    title: "Nothing joins these two",
    quote: "2.2 kW motor on a slotted base",
  })

  // 2. Constr Reqs & Loads (1)
  const constrBox = await boxFor("IGA-2026-490-2", CONSTR_REQS)

  expect(constrBox.stored).toHaveLength(1)
  expect(constrBox.stored[0]).toMatchObject({
    entryKind: "note",
    title: "Tolerance for something else",
    quote: "Ra <= 1.6 um",
  })

  // 3. Math & Constr Groups (2)
  const mathBox = await boxFor("IGA-2026-490-2", MATH_GROUPS)

  expect(mathBox.stored).toHaveLength(2)
  expect(mathBox.stored[0]).toMatchObject({
    entryKind: "warning",
    warningKey: "MM-7",
    sentence: "MM-7 has a safety factor of 1.727, below 2.0.",
    advice: "Spread the feet of the Base Frame Weldment, or lower the hopper.",
  })
  expect(mathBox.stored[1]).toMatchObject({
    entryKind: "note",
    title: "Load left out",
    why: "LD-03 has a design load of 79.575.",
    quote: "Shaft torsional shear stress",
  })

  // 4. Definitive Spec (2)
  const specBox = await boxFor("IGA-2026-490-2", DEFINITIVE_SPEC)

  expect(specBox.stored).toHaveLength(2)
  expect(specBox.stored[0]).toMatchObject({
    entryKind: "warning",
    warningKey: "budget",
    sentence: "The parts cost GHS 4,280, GHS 80 over the budget cap.",
  })
  expect(specBox.stored[1]).toMatchObject({
    entryKind: "note",
    title: "Not for food",
    quote: "Discharge Chute",
  })

  // 5. V&V Charter & BCs (2)
  const charterBox = await boxFor("IGA-2026-490-3", VV_CHARTER)

  expect(charterBox.stored).toHaveLength(2)
  expect(charterBox.stored[0]).toMatchObject({
    entryKind: "note",
    title: "Property looks wrong",
    why: "VVM-02 is stainless steel too and has 193 GPa.",
    quote: "AISI 316L SS",
  })
  expect(charterBox.stored[1]).toMatchObject({
    entryKind: "note",
    title: "Load not applied",
    why: "LD-03 has a design load of 79.575.",
    quote: "31.83 N·m tuber jam torque",
  })

  // 6. FEA Results & Opt (3)
  const resultsBox = await boxFor("IGA-2026-490-3", FEA_RESULTS)

  expect(resultsBox.stored).toHaveLength(3)
  expect(
    resultsBox.stored.map((entry) =>
      entry.entryKind === "warning" ? entry.sentence : entry.why
    )
  ).toEqual([
    "SIM-05 has a safety factor of 1.776, below 2.0.",
    "SIM-05 has a first mode of 46.5 Hz, near 2 × 23.3 Hz.",
    "OPT-03 is not closed.",
  ])
})

it("lets the supervisor see the boxes without buttons", async () => {
  const sup = await boxFor(
    "IGA-2026-490-3",
    FEA_RESULTS,
    mensahBonsu.email,
    ["SUP"]
  )

  expect(sup).toMatchObject({
    maySee: true,
    mayDecide: false,
    mayAsk: false,
  })
  expect(sup.stored).toHaveLength(3)
})

it("stays the same when seeded again", async () => {
  const before = await boxFor("IGA-2026-490-3", FEA_RESULTS)

  await seed(testDatabaseUrl(), all)
  expect(await boxFor("IGA-2026-490-3", FEA_RESULTS)).toEqual(before)
})
