import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import { signatureFields } from "@imhogen/engine/records/signatures"
import { systemValuesOf } from "@/server/records/system-values"
import { tools } from "@imhogen/engine/tools/registry"
import { allTools } from "@/workbooks"

const database = createTestDatabase()

for (const tool of allTools) {
  if (!tools.getTool(tool.id)) {
    tools.registerTool(tool)
  }
}

const signed = allTools.filter((tool) => signatureFields(tool.id).length > 0)

let signer: string

let projects: Record<"Tier_1" | "Tier_3", string>

async function addProject(track: "Tier_1" | "Tier_3") {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO projects (name, request_id, service_track) VALUES ('Meat Slicer', $1, $2) RETURNING id",
    [`PMI-${Math.round(Math.random() * 1e12)}`, track]
  )

  return rows[0]!.id
}

beforeEach(async () => {
  await resetTestData(database)

  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ('Samuel Tetteh', 'samuel@imhogen.test') RETURNING id"
  )

  signer = rows[0]!.id
  projects = {
    Tier_1: await addProject("Tier_1"),
    Tier_3: await addProject("Tier_3"),
  }
})

afterAll(async () => {
  await database.pool.end()
})

// The tool page and the PDF hand each tool's system values the record as
// stored, each signature holding the signer's id. A tool whose values look
// the signer up, such as D7.3's Issued By, must build from it, whatever it
// does with each signature.
describe("the values the system fills, on a signed record", () => {
  it.each(signed.map((tool) => [tool.id, tool] as const))(
    "builds %s's from its signatures as stored",
    async (_id, tool) => {
      const projectId = projects[tool.tier === 3 ? "Tier_3" : "Tier_1"]

      const payload: JsonObject = Object.fromEntries(
        signatureFields(tool.id).map((field) => [
          field.key,
          { signedBy: signer, signedAt: "2027-06-21T10:15:00.000Z" },
        ])
      )

      const { rows } = await database.pool.query<{ id: string }>(
        "INSERT INTO tool_records (project_id, tool_id, cycle, state, payload, submitted_at, locked_at) VALUES ($1, $2, 1, 'locked', $3, now(), now()) RETURNING id",
        [projectId, tool.id, payload]
      )

      await expect(
        systemValuesOf(database, projectId, tool.id, {
          id: rows[0]!.id,
          state: "locked",
          payload,
        })
      ).resolves.toBeDefined()
    }
  )

  it("fills D7.3's Issued By with the signer's name", async () => {
    const payload: JsonObject = {
      poSignature: { signedBy: signer, signedAt: "2027-06-21T10:15:00.000Z" },
    }

    const values = await systemValuesOf(database, projects.Tier_1, "D7.3", {
      id: crypto.randomUUID(),
      state: "locked",
      payload,
    })

    expect(values.issuedBy).toBe("Samuel Tetteh")
  })
})
