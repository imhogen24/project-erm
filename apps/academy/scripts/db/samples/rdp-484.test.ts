import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  aiSuggestions,
  people,
  projectDetails,
  projectLimits,
  projectPhases,
  projects,
  toolRecords,
  workspaces,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { FUNCTION_STRUCTURE, MORPH_MATRIX, TRANSFORMATION } from "@/lib/tool-id"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { suggestedSolutions } from "./rdp-484"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([suggestedSolutions])

describe("RDP-484 sample project: Cassava Grater with Suggested Solutions", () => {
  beforeAll(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
    await seed(testDatabaseUrl(), all)
  })

  afterAll(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
  })

  it("seeds IGA-2026-484 on Studio AI with approved P1 (budget 4800), open P2 first 3 screens, and 3 waiting suggestions each on P3b and P4.1", async () => {
    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.requestId, "IGA-2026-484"))

    expect(project).toBeDefined()
    expect(project!.name).toBe("Cassava Grater with Suggested Solutions")
    expect(project!.serviceTrack).toBe("AC-PD")

    const [details] = await database
      .select()
      .from(projectDetails)
      .where(eq(projectDetails.projectId, project!.id))

    const [workspace] = await database
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, details!.workspaceId))

    expect(workspace!.name).toBe("Solution Studio Team 2026")
    expect(workspace!.plan).toBe("studio_ai")
    expect(workspace!.planEndsOn).toBeNull()

    const [budget] = await database
      .select()
      .from(projectLimits)
      .where(
        and(
          eq(projectLimits.projectId, project!.id),
          eq(projectLimits.limit, "budget_cap")
        )
      )

    expect(budget!.value).toBe(4800)

    const phases = await database
      .select()
      .from(projectPhases)
      .where(eq(projectPhases.projectId, project!.id))

    expect(phases.find((p) => p.workbook === "02A")?.state).toBe("approved")
    expect(phases.find((p) => p.workbook === "02B")?.state).toBe("open")

    const p2Records = await database
      .select({ toolId: toolRecords.toolId })
      .from(toolRecords)
      .where(eq(toolRecords.projectId, project!.id))

    const p2Ids = p2Records
      .map((r) => r.toolId)
      .filter((id) => id.startsWith("02B-"))
      .toSorted()

    expect(p2Ids).toEqual(
      [TRANSFORMATION, FUNCTION_STRUCTURE, MORPH_MATRIX].toSorted()
    )

    const [lead] = await database
      .select()
      .from(people)
      .where(eq(people.email, "solutions.lead@university.example"))

    expect(lead?.name).toBe("Adwoa Mensima")

    const p3bSuggestions = await database
      .select({ kind: aiSuggestions.kind })
      .from(aiSuggestions)
      .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
      .where(
        and(
          eq(toolRecords.projectId, project!.id),
          eq(toolRecords.toolId, FUNCTION_STRUCTURE),
          eq(aiSuggestions.state, "pending")
        )
      )

    const p41Suggestions = await database
      .select({ kind: aiSuggestions.kind })
      .from(aiSuggestions)
      .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
      .where(
        and(
          eq(toolRecords.projectId, project!.id),
          eq(toolRecords.toolId, MORPH_MATRIX),
          eq(aiSuggestions.state, "pending")
        )
      )

    expect(p3bSuggestions).toHaveLength(3)
    expect(p41Suggestions).toHaveLength(3)
    expect(p3bSuggestions.map((s) => s.kind).toSorted()).toEqual([
      "missing_evoked",
      "missing_number",
      "not_a_function",
    ])
    expect(p41Suggestions.map((s) => s.kind).toSorted()).toEqual([
      "another_way",
      "same_way_twice",
      "wrong_function",
    ])
  })
})
