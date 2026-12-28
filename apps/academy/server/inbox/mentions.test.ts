import { addComment, resolveComment } from "@imhogen/engine/comments/comments"
import { markAllRead } from "@imhogen/engine/notifications/notifications"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { MASTER_SPEC } from "@/lib/tool-id"
import { commentRefusal } from "@/server/phases/comment-refusal"
import {
  createReviewWorld,
  refused,
  withCell,
  type Team,
} from "@/server/phases/testing"

import { settleMention } from "./settle-mention"
import { inboxOf, seen } from "./testing"

vi.setConfig({ testTimeout: 40_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

const { read, joinAs, setStatus, leave, unconfirm } = inboxOf(world)

let team: Team

let esi: string

const setUp = world.once(async () => {
  const made = await world.setUp()

  await world.save(
    made,
    made.kwaku,
    MASTER_SPEC,
    withCell({ specifications: [{}] }, "specifications", 0, {
      parameter: "Length",
    })
  )

  return made
})

beforeEach(async () => {
  team = await setUp()
  esi = (await world.emailOf(team.esi)).name
})

afterAll(async () => {
  await database.pool.end()
})

// By the supervisor, unless said otherwise.
async function write(
  body: string,
  {
    by = team.lecturer,
    parentId,
    onRow = false,
  }: { by?: string; parentId?: string; onRow?: boolean } = {}
) {
  const recordId = (await currentRecordId(database, team.id, MASTER_SPEC))!

  const { id } = await addComment({
    ctx: ctx(by),
    input: {
      recordId,
      body,
      parentId,
      row: onRow ? { field: "specifications", key: "DS-001" } : undefined,
    },
  })

  return id
}

const done = (commentId: string, person = team.esi) =>
  settleMention({ ctx: ctx(person), input: { commentId } })

const texts = async (person = team.esi) =>
  (await read(person)).map(({ text }) => text)

const readLines = async (person = team.esi) =>
  (
    await database.pool.query<{ path: string }>(
      "SELECT path FROM notifications WHERE person_id = $1 AND kind = 'mentioned' AND read_at IS NOT NULL",
      [person]
    )
  ).rows.map(({ path }) => path.split("#comment-")[1])

const settled = async () =>
  (await database.pool.query("SELECT * FROM settled_mentions")).rows

describe("a mention in the inbox", () => {
  it("says who wrote what, on which screen and row, and opens the comment", async () => {
    const first = await write(`@${esi} which test?`, { onRow: true })
    const second = await write(`@${esi} and the title?`)
    const from = (await world.emailOf(team.lecturer)).name
    const path = `/projects/${team.id}/tools/${MASTER_SPEC}#comment-`

    expect((await read(team.esi)).map(seen)).toEqual([
      expect.objectContaining({
        what: `${from} mentioned you on P1.6 Master Design Spec`,
        path: path + second,
        text: `@${esi} and the title?`,
        from,
      }),
      expect.objectContaining({
        what: `${from} mentioned you on P1.6 Master Design Spec, DS-001`,
        path: path + first,
      }),
    ])
    expect(await read(team.kwaku)).toEqual([])
    expect(await read(team.lecturer)).toEqual([])
  })

  it("stays when the line in the bell is read, and goes with a reply", async () => {
    const id = await write(`@${esi} which test?`)

    await markAllRead(database, team.esi)
    expect(await texts()).toHaveLength(1)

    // Somebody else's answer changes nothing.
    await write("I ask too.", { by: team.kwaku, parentId: id })
    expect(await texts()).toHaveLength(1)

    await write("The strength test.", { by: team.esi, parentId: id })
    expect(await texts()).toEqual([])

    await write(`@${esi} and who?`, { parentId: id })
    expect(await texts()).toEqual([`@${esi} and who?`])
  })

  it("goes with Done, which reads its line, and a newer one is back", async () => {
    const id = await write(`@${esi} which test?`)

    await done(id)
    expect(await texts()).toEqual([])
    expect(await readLines()).toEqual([id])

    // Again, as from a second tab.
    await done(id)
    expect(await settled()).toHaveLength(1)

    await write(`@${esi} once more`, { parentId: id })
    expect(await texts()).toEqual([`@${esi} once more`])
  })

  it("is one row for a thread, the newest, which an older Done leaves", async () => {
    const first = await write(`@${esi} one`)
    const second = await write(`@${esi} two`, { parentId: first })

    expect(await texts()).toEqual([`@${esi} two`])
    await done(first)
    expect(await texts()).toEqual([`@${esi} two`])
    expect(await readLines()).toEqual([first])

    await done(second)
    expect(await texts()).toEqual([])
    // An older page never brings it back.
    await done(first)
    expect(await texts()).toEqual([])
  })

  it("keeps the newer of two in one millisecond", async () => {
    const first = await write(`@${esi} one`)
    const second = await write(`@${esi} two`, { parentId: first })

    await database.pool.query(
      `UPDATE record_comments SET created_at = CASE id
         WHEN $1 THEN '2026-12-20 10:00:00.123100+00'::timestamptz
         ELSE '2026-12-20 10:00:00.123900+00'::timestamptz END
       WHERE id IN ($1, $2)`,
      [first, second]
    )
    await done(first)
    expect(await texts()).toEqual([`@${esi} two`])
    await done(second)
    expect(await texts()).toEqual([])
  })

  it("goes once the thread is resolved", async () => {
    const id = await write(`@${esi} which test?`)

    await resolveComment({ ctx: ctx(team.kwaku), input: { commentId: id } })
    expect(await texts()).toEqual([])
  })

  it("is there exactly while the person may still comment", async () => {
    const observer = await joinAs(team, "Kofi Asante", "Mentor")

    await write(`@${esi} which test?`)
    await write("@Kofi Asante which test?")

    const lecturer = (await world.emailOf(team.lecturer)).name

    await write(`@${lecturer} this one`, { by: team.kwaku })

    const agrees = async (expected: boolean[]) => {
      const people = [team.esi, observer, team.lecturer]

      const has = await Promise.all(
        people.map(async (person) => (await read(person)).length === 1)
      )

      const may = await Promise.all(
        people.map(
          async (person) =>
            (await commentRefusal(database, person, {
              projectId: team.id,
              toolId: MASTER_SPEC,
            })) === undefined
        )
      )

      expect(has).toEqual(expected)
      expect(may).toEqual(expected)
    }

    await agrees([true, true, true])

    for (const state of ["skipped", "open"] as const) {
      await database.pool.query("UPDATE project_phases SET state = $1", [state])
      await agrees(Array.from({ length: 3 }, () => state === "open"))
    }

    for (const status of ["closed", "completed", "active"]) {
      await setStatus(team, status)
      await agrees(Array.from({ length: 3 }, () => status === "active"))
    }

    await unconfirm(team.lecturer)
    await database.pool.query(
      "UPDATE person_project_roles SET role = 'Observer' WHERE person_id = $1",
      [observer]
    )
    await agrees([true, false, false])
    await leave(team.esi)
    await agrees([false, false, false])
  })
})

describe("Done from somebody else", () => {
  it("is refused as not there, and changes nothing", async () => {
    const id = await write(`@${esi} which test?`)
    const plain = await write("No names here")
    const not = "This mention is not there."

    expect(await refused(done(id, team.kwaku))).toBe(not)
    expect(await refused(done(id, team.ama))).toBe(not)
    expect(await refused(done(plain))).toBe(not)
    expect(await refused(done("nothing"))).toBe(not)
    expect(await refused(done(crypto.randomUUID()))).toBe(not)
    expect(await settled()).toEqual([])
    expect(await readLines()).toEqual([])
    expect(await texts()).toHaveLength(1)

    await leave(team.esi)
    expect(await refused(done(id))).toBe(not)
    expect(await settled()).toEqual([])
  })
})
