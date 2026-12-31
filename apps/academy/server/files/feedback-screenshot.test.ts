import { randomUUID } from "node:crypto"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it } from "vitest"
import { z } from "zod"

import { files } from "@/db/schema"
import { sendFeedback } from "@/server/app-feedback/send-feedback"
import { createWorld, NOW, type People } from "@/server/projects/testing"

import { putStoredFile } from "./stored-files"
import { finishUpload, startUploads } from "./uploads"

const world = createWorld()

const { database, ctx } = world

const BYTES = "the bytes"

const PICTURE = { name: "parts-list.png", type: "image/png", size: 9 }

const REFUSED = "Use a PNG, JPEG or WebP picture of at most 16 MB."

let who: People

beforeEach(async () => {
  who = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const asking = (actor: string | null) => ({
  session: async () => (actor ? { user: { id: actor } } : null),
  database: () => database,
  now: NOW,
})

const post = (body: JsonObject) =>
  new Request("http://localhost/api/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

const start = (
  actor: string | null,
  asked: (typeof PICTURE)[] = [PICTURE],
  more: JsonObject = {}
) =>
  startUploads(
    post({ kind: "feedbackScreenshot", files: asked, ...more }),
    asking(actor)
  )

const startedSchema = z.object({
  uploads: z.tuple([
    z.object({
      url: z.string(),
      headers: z.record(z.string(), z.string()),
      ticket: z.string(),
    }),
  ]),
})

async function uploaded(actor: string, more?: JsonObject) {
  const answer = await start(actor, [PICTURE], more)
  const [upload] = startedSchema.parse(await answer.json()).uploads

  await putStoredFile(
    new Request(`http://localhost${upload.url}`, {
      method: "PUT",
      headers: { ...upload.headers, "content-length": String(BYTES.length) },
      body: BYTES,
    }),
    NOW
  )

  return upload.ticket
}

const finish = (actor: string | null, ticket: string) =>
  finishUpload(post({ ticket }), asking(actor))

async function sendFive(actor: string) {
  for (let sent = 0; sent < 5; sent += 1) {
    await sendFeedback({
      ctx: ctx(actor),
      input: {
        formId: randomUUID(),
        role: "student",
        projectId: "",
        groupId: "",
        part: "research",
        phase: "",
        rating: "3",
        worksWell: "The checks",
        toImprove: "",
        fileId: "",
        allowsQuote: false,
      },
      now: NOW,
    })
  }
}

it("is kept with no project, also when one is named", async () => {
  const projectId = await world.start(who.kwaku, who.workspace)
  const ticket = await uploaded(who.kwaku, { projectId, toolId: "02A-P1.1" })
  const answer = await finish(who.kwaku, ticket)

  expect(answer.status).toBe(200)

  const { id } = z.object({ id: z.string() }).parse(await answer.json())
  const [file] = await database.select().from(files).where(eq(files.id, id))

  expect(file).toMatchObject({
    projectId: null,
    uploadedBy: who.kwaku,
    contentType: "image/png",
    name: PICTURE.name,
  })
})

it("is one PNG, JPEG or WebP of at most 16,777,216 bytes", async () => {
  expect(
    (await start(who.kwaku, [{ ...PICTURE, size: 16_777_216 }])).status
  ).toBe(200)

  for (const asked of [
    [{ ...PICTURE, size: 16_777_217 }],
    [{ ...PICTURE, name: "a.svg", type: "image/svg+xml" }],
    [PICTURE, PICTURE],
  ]) {
    const answer = await start(who.kwaku, asked)

    expect(answer.status).toBe(400)
    expect(await answer.json()).toEqual({ message: REFUSED })
  }
})

it("is refused signed out, and to staff without an account", async () => {
  for (const actor of [null, who.ama]) {
    expect((await start(actor)).status).toBe(403)
  }
})

it("is refused after the fifth feedback of the day, also when it is finished", async () => {
  const ticket = await uploaded(who.kwaku)

  await sendFive(who.kwaku)

  for (const answer of [
    await start(who.kwaku),
    await finish(who.kwaku, ticket),
  ]) {
    expect(answer.status).toBe(403)
    expect(await answer.json()).toEqual({
      message: "You have sent 5 today. Send more tomorrow.",
    })
  }

  expect(await database.select().from(files)).toEqual([])
})

it("is finished only by who asked, as the kind the ticket holds", async () => {
  const ticket = await uploaded(who.kwaku)

  expect((await finish(who.esi, ticket)).status).toBe(403)

  const [content, signature] = ticket.split(".")

  const changed = Buffer.from(
    Buffer.from(content!, "base64url")
      .toString()
      .replace("feedbackScreenshot", "recordFiles")
  ).toString("base64url")

  expect((await finish(who.kwaku, `${changed}.${signature}`)).status).toBe(403)
  expect(await database.select().from(files)).toEqual([])
})
