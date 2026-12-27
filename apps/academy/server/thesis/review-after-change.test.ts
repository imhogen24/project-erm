import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { files, toolRecords } from "@/db/schema"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"
import { withCell, type Team } from "@/server/phases/testing"

import { createThesisWorld, PUGH } from "./testing-review"

// Each test takes the second phase through a change.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

// A screen of the third phase that holds a photo.
registerTool(
  defineTool({
    id: "X4",
    name: "Weld photos",
    workbook: "02C",
    tier: "both",
    fields: [{ key: "photo", label: "Photo", type: "fileLink" }],
  })
)

const world = createThesisWorld()

const { stands, handOver, write, unread } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

describe("an approved phase that changes", () => {
  it("takes back the approval of a chapter that uses what differs, and says which phase", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await write("CH-02")
    await world.pass("CH-04")
    await world.pass("CH-02")

    await world.changeP2(40)

    expect(await stands("CH-04")).toEqual(["drafting", "changed", "P2"])
    expect(await stands("CH-02")).toEqual(["ready", "approved"])
  })

  it("changes nothing while it is open, nor when no part the chapter uses differs", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await world.pass("CH-04")

    await world.changeP2(40, async () => {
      expect(await stands("CH-04")).toEqual(["ready", "approved"])
      // Another table of the same screen, which the chapter does not use.
      await world.edit(team, team.kwaku, BELIEVE_AND_PUGH, (payload) =>
        withCell(payload, "risks", 0, { risk: "The belt slips when wet" })
      )
      expect(await stands("CH-04")).toEqual(["ready", "approved"])
    })

    const { chapters } = await world.page()

    expect(chapters[3]!.work[0]!.version).toBe(2)
    expect(await stands("CH-04")).toEqual(["ready", "approved"])
  })

  it("takes back the approval when words a part reads from another screen differ", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await world.pass("CH-04")

    // The matrix names the concepts of the screen before it.
    await world.changeP2(40, async () => {
      await world.edit(team, team.kwaku, CONCEPT_SYNTHESIS, (payload) =>
        withCell(payload, "concepts", 0, { name: "Twin drum" })
      )
    })

    expect(await stands("CH-04")).toEqual(["drafting", "changed", "P2"])
  })

  it("takes back the approval when a file is replaced by one of the same name", async () => {
    const { database } = world

    const photo = async (key: string) => {
      const [file] = await database
        .insert(files)
        .values({
          storage: "seed",
          key,
          name: "weld.jpg",
          size: 10,
          contentType: "image/jpeg",
          uploadedBy: team.kwaku,
          projectId: team.id,
        })
        .returning({ id: files.id })

      return { photo: `file:${file!.id}` }
    }

    // No permission names X4, so nobody can save it.
    await database.insert(toolRecords).values({
      projectId: team.id,
      toolId: "X4",
      state: "locked",
      payload: await photo("first"),
    })
    await write("CH-05", "One", { approved: "X4:photo" })
    await world.pass("CH-05")
    expect(await stands("CH-05")).toEqual(["ready", "approved"])

    await database
      .update(toolRecords)
      .set({ payload: await photo("second") })
      .where(eq(toolRecords.toolId, "X4"))
    expect(await stands("CH-05")).toEqual(["drafting", "changed", "P3"])
  })

  it("takes back a hand-over, whose line in the bell is then read", async () => {
    await write("CH-04", "One", { approved: PUGH })
    await write("CH-02")
    await handOver("CH-04")
    await handOver("CH-02")

    await world.changeP2(40)

    expect(await stands("CH-04")).toEqual(["drafting", undefined])
    expect(
      (await unread("chapter_handed_over")).map(({ title }) => title)
    ).toEqual(["CH-02 of Peeler is ready for your review"])
  })
})
