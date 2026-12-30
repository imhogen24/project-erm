import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { sendRecordFile } from "@imhogen/engine/files/send-record-file"
import { eq, sql } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import { z } from "zod"

import { files, projectPhases } from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { saveScreen } from "@/server/phases/save-screen"
import { createWorld, type People } from "@/server/projects/testing"

import { diskStore } from "./disk-store"
import { minutesAfter } from "./signed-text"
import { getStoredFile, putStoredFile } from "./stored-files"
import { finishUpload, startUploads } from "./uploads"

const world = createWorld()

const { database, ctx } = world

const NOW = new Date("2027-03-01T10:00:00Z")

const PHOTO = { name: "Rig (été).png", type: "image/png", size: 9 }

const BYTES = "the bytes"

let who: People

let projectId: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
  await world.makeReady(projectId, who.kwaku, who.lecturer)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await database.pool.end()
})

const asking = (actor: string | null, now = NOW) => ({
  session: async () => (actor ? { user: { id: actor } } : null),
  database: () => database,
  now,
})

const postText = (body: string, type = "application/json") =>
  new Request("http://localhost/api/uploads", {
    method: "POST",
    headers: { "content-type": type },
    body,
  })

const post = (body: JsonObject) => postText(JSON.stringify(body))

const startedSchema = z.object({
  uploads: z.array(
    z.object({
      url: z.string(),
      headers: z.record(z.string(), z.string()),
      ticket: z.string(),
    })
  ),
})

const asked = (more: JsonObject = {}) => ({
  kind: "recordFiles",
  projectId,
  toolId: DESIGN_BRIEF,
  files: [PHOTO],
  ...more,
})

async function start(more?: JsonObject) {
  const answer = await startUploads(post(asked(more)), asking(who.kwaku))

  expect(answer.status).toBe(200)

  return startedSchema.parse(await answer.json()).uploads[0]!
}

const send = (
  { url, headers }: { url: string; headers: Record<string, string> },
  body = BYTES
) =>
  putStoredFile(
    new Request(`http://localhost${url}`, {
      method: "PUT",
      headers: { ...headers, "content-length": String(body.length) },
      body,
    }),
    NOW
  )

const finish = async (
  ticket: string,
  actor: string | null = who.kwaku,
  now?: Date
) => {
  const answer = await finishUpload(post({ ticket }), asking(actor, now))

  return { status: answer.status, body: await answer.json() }
}

const rows = () =>
  database.select().from(files).where(eq(files.projectId, projectId))

describe("asking to upload", () => {
  it("answers each file with its own address, headers and ticket", async () => {
    const answer = await startUploads(
      post(
        asked({
          kind: "drawingFiles",
          files: [
            { name: "a.json", type: "application/json", size: 5 },
            { name: "a.png", type: "image/png", size: 6 },
          ],
        })
      ),
      asking(who.kwaku)
    )

    const { uploads } = startedSchema.parse(await answer.json())

    expect(uploads.map(({ headers }) => headers["content-type"])).toEqual([
      "application/json",
      "image/png",
    ])
    expect(new Set(uploads.map(({ url }) => url)).size).toBe(2)
  })

  it("refuses with words and a 4xx status, one wrong file refusing all", async () => {
    for (const body of [
      asked({ files: [PHOTO, { ...PHOTO, type: "text/html" }] }),
      asked({ files: [{ ...PHOTO, size: 16 * 1_048_576 + 1 }] }),
      asked({ files: Array.from({ length: 11 }, () => PHOTO) }),
      asked({ files: [] }),
      asked({ files: [{ ...PHOTO, type: "image/png\r\nx: y" }] }),
      asked({ files: [{ ...PHOTO, name: "a\0.png" }] }),
      asked({ files: [{ ...PHOTO, size: -1 }] }),
      asked({ kind: "otherFiles" }),
      asked({ projectId: "1" }),
    ]) {
      const answer = await startUploads(
        postText(JSON.stringify(body)),
        asking(who.kwaku)
      )

      expect(answer.status, JSON.stringify(body)).toBe(400)
      expect(await answer.json()).toEqual({ message: expect.any(String) })
    }
  })

  it("refuses a body that is not JSON", async () => {
    const answer = await startUploads(postText("not json"), asking(who.kwaku))

    expect(answer.status).toBe(400)
  })

  it("takes JSON only, at both addresses", async () => {
    const { ticket } = await start()

    const started = await startUploads(
      postText(JSON.stringify(asked()), "text/plain"),
      asking(who.kwaku)
    )

    const finished = await finishUpload(
      postText(JSON.stringify({ ticket }), "text/plain"),
      asking(who.kwaku)
    )

    expect([started.status, finished.status]).toEqual([400, 400])
  })
})

describe("finishing an upload", () => {
  it("keeps the file with its name and type, and it opens for who may see it", async () => {
    const upload = await start()

    expect((await send(upload)).status).toBe(200)

    const { status, body } = await finish(upload.ticket)
    const [row] = await rows()

    expect(status).toBe(200)
    expect(body).toEqual({ id: row!.id, name: PHOTO.name })
    expect(row).toMatchObject({
      storage: "r2",
      key: expect.stringMatching(/^files\/[0-9a-f-]{36}$/),
      size: PHOTO.size,
      contentType: "image/png",
      uploadedBy: who.kwaku,
    })

    const reference = fileReference(row!.id)

    const { id: recordId } = await saveScreen({
      ctx: ctx(who.kwaku),
      input: {
        projectId,
        toolId: DESIGN_BRIEF,
        values: { contextDiagram: { scene: reference, image: reference } },
      },
    })

    const open = (actor: string) =>
      sendRecordFile({
        ctx: ctx(actor),
        input: {
          request: new Request(
            `http://localhost/api/files/${recordId}?ref=${reference}`
          ),
          recordId,
        },
      })

    const link = (await open(who.kwaku)).headers.get("location")!
    const opened = await getStoredFile(new Request(link))

    expect(await opened.text()).toBe(BYTES)
    expect(opened.headers.get("content-disposition")).toContain(
      "filename*=UTF-8''Rig%20%28%C3%A9t%C3%A9%29.png"
    )
    await expect(open(who.yaw)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404")

    // A row of the retired storage has no file any more. No code can write it, so the
    // test does it by hand.
    await database
      .update(files)
      .set({ storage: sql`'uploadthing'` })
      .where(eq(files.id, row!.id))
    await expect(open(who.kwaku)).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;404"
    )
  })

  it("twice gives the same file and one row, and copies nothing again", async () => {
    const upload = await start()

    await send(upload)

    const keep = vi.spyOn(diskStore, "keep")
    const first = await finish(upload.ticket)
    const second = await finish(upload.ticket)

    expect(first.status).toBe(200)
    expect(second).toEqual(first)
    expect(keep).toHaveBeenCalledTimes(1)
    expect(await rows()).toHaveLength(1)
  })

  it("two at the same time give the same file and one row", async () => {
    const upload = await start()

    await send(upload)

    const [first, second] = await Promise.all([
      finish(upload.ticket),
      finish(upload.ticket),
    ])

    expect(first.status).toBe(200)
    expect(second).toEqual(first)
    expect(await rows()).toHaveLength(1)
  })

  it("before the file arrived, or with a wrong size, saves no row", async () => {
    const upload = await start()

    expect((await finish(upload.ticket)).status).toBe(409)

    await send(upload)
    vi.spyOn(diskStore, "sizeOf").mockResolvedValue(PHOTO.size + 1)
    expect((await finish(upload.ticket)).status).toBe(409)
    expect(await rows()).toEqual([])
  })

  it("is refused once the phase was submitted meanwhile, and saves no row", async () => {
    const upload = await start()

    await send(upload)
    await database
      .update(projectPhases)
      .set({ state: "in_review" })
      .where(eq(projectPhases.projectId, projectId))

    expect(await finish(upload.ticket)).toEqual({
      status: 403,
      body: { message: "This phase is not open." },
    })
    expect(await rows()).toEqual([])
  })

  it("works for 2 hours, for the same person and with the ticket as it was made", async () => {
    const upload = await start()

    await send(upload)

    const [content, signature] = upload.ticket.split(".")
    const read = Buffer.from(content!, "base64url").toString()

    const changed = Buffer.from(
      read.replace(DESIGN_BRIEF, "02A-P1.6")
    ).toString("base64url")

    expect(changed).not.toBe(content)

    for (const [ticket, actor, now] of [
      [`${changed}.${signature}`, who.kwaku, NOW],
      [content!, who.kwaku, NOW],
      // Signed with the same secret, for something else.
      [upload.url.split("upload=")[1]!, who.kwaku, NOW],
      [upload.ticket, who.kwaku, minutesAfter(NOW, 121)],
      [upload.ticket, who.lecturer, NOW],
      [upload.ticket, null, NOW],
    ] as const) {
      expect((await finish(ticket, actor, now)).status).toBe(403)
    }

    expect(await rows()).toEqual([])
    expect(
      (await finish(upload.ticket, who.kwaku, minutesAfter(NOW, 119))).status
    ).toBe(200)
  })

  it("says so when there is no storage any more", async () => {
    const upload = await start()

    await send(upload)
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("R2_BUCKET", "")
    expect(await finish(upload.ticket)).toEqual({
      status: 403,
      body: { message: "Files cannot be uploaded right now." },
    })
  })
})
