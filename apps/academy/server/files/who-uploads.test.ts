import {
  whoUploads,
  type UploadChecks,
} from "@imhogen/engine/files/who-uploads"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projects } from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { createWorld, type People } from "@/server/projects/testing"

const world = createWorld()

const { database } = world

const NOT_YOURS = "You cannot attach files to this tool"

const NOT_OPEN = "This phase is not open."

let who: People

let projectId: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
  await world.makeReady(projectId, who.kwaku, who.lecturer)
})

afterAll(async () => {
  await database.pool.end()
})

const close = () =>
  database
    .update(projects)
    .set({ status: "on_hold" })
    .where(eq(projects.id, projectId))

const ask = (actor: string | null, refusal?: UploadChecks["refusal"]) =>
  whoUploads(
    {
      session: async () => (actor ? { user: { id: actor } } : null),
      database: () => database,
      refusal,
    },
    new Headers(),
    { projectId, toolId: DESIGN_BRIEF }
  )

// Each case also breaks every rule after its own, so a check that moves is seen.
describe("who may attach a file to a screen", () => {
  it("reads who is signed in from the request", async () => {
    const session = vi.fn<UploadChecks["session"]>(async () => null)
    const headers = new Headers({ cookie: "session=1" })

    await whoUploads({ session, database: () => database }, headers, {
      projectId,
      toolId: DESIGN_BRIEF,
    })
    expect(session).toHaveBeenCalledWith(headers)
  })

  it("asks first that somebody is signed in", async () => {
    const refusal = vi.fn(async () => NOT_OPEN)

    await close()
    expect(await ask(null, refusal)).toEqual({ refused: NOT_YOURS })
    expect(refusal).not.toHaveBeenCalled()
  })

  it("then gives the app's own reason, in its words", async () => {
    await close()
    expect(await ask(who.yaw, async () => NOT_OPEN)).toEqual({
      refused: NOT_OPEN,
    })
  })

  it("then that the person may write this screen", async () => {
    await close()
    expect(await ask(who.yaw, async () => undefined)).toEqual({
      refused: NOT_YOURS,
    })
    expect(await ask(who.lecturer)).toEqual({ refused: NOT_YOURS })
  })

  it("then that the project is active", async () => {
    await close()
    expect(await ask(who.kwaku)).toEqual({
      refused: "This project is not active",
    })
  })

  it("answers with the person and the project when nothing refuses", async () => {
    expect(await ask(who.kwaku, async () => undefined)).toEqual({
      personId: who.kwaku,
      projectId,
    })
  })
})
