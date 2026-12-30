import { defineApp } from "@imhogen/engine/app-definition"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { FileNotFoundError, fileLinkFor } from "@imhogen/engine/files/files"
import { sendRecordFile } from "@imhogen/engine/files/send-record-file"
import { seedFiles, type FileStorage } from "@imhogen/engine/files/storage"
import { recordUpload } from "@imhogen/engine/files/uploads"
import { eq } from "drizzle-orm"
import { afterAll, afterEach, beforeEach, expect, it } from "vitest"

import { files } from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { academyApp } from "@/server/app-definition"
import { saveScreen } from "@/server/phases/save-screen"
import { createWorld, type People } from "@/server/projects/testing"

const world = createWorld()

const { database, ctx } = world

const SCRIPT = "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>"

const store: FileStorage = {
  signedLink: async (key) => `https://store.example/${key}`,
  read: async () => Buffer.from(SCRIPT),
  write: async () => "",
  remove: async () => undefined,
}

let who: People

let projectId: string

let recordId: string

let reference: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
  await world.makeReady(projectId, who.kwaku, who.lecturer)

  const image = await upload("image/svg+xml")
  const scene = await upload("application/json")

  reference = fileReference(image)

  const saved = await saveScreen({
    ctx: ctx(who.kwaku),
    input: {
      projectId,
      toolId: DESIGN_BRIEF,
      values: {
        contextDiagram: { scene: fileReference(scene), image: reference },
      },
    },
  })

  recordId = saved.id
})

afterEach(() => defineApp(academyApp))

afterAll(async () => {
  await database.pool.end()
})

async function upload(contentType: string) {
  const { id } = await recordUpload(
    database,
    who.kwaku,
    { key: crypto.randomUUID(), name: "diagram", size: 60, contentType },
    projectId
  )

  return id
}

const open = (content: boolean) =>
  sendRecordFile({
    ctx: ctx(who.kwaku),
    input: {
      request: new Request(
        `http://localhost/api/files/${recordId}?ref=${reference}${content ? "&content=1" : ""}`
      ),
      recordId,
    },
  })

it("a new file goes to the storage the app names", async () => {
  const storedIn = async () => {
    const id = await upload("image/png")

    const [file] = await database
      .select({ storage: files.storage })
      .from(files)
      .where(eq(files.id, id))

    return file!.storage
  }

  expect(await storedIn()).toBe("uploadthing")

  defineApp({ ...academyApp, newFileStorage: "seed" })
  expect(await storedIn()).toBe("seed")
})

it("a file opens from the app's own storage, asked for each time", async () => {
  let link = "https://first.example"

  defineApp({
    ...academyApp,
    storages: () => {
      const now = link

      return { uploadthing: { ...store, signedLink: async () => now } }
    },
  })
  expect((await open(false)).headers.get("location")).toBe(`${link}/`)

  link = "https://second.example"
  expect((await open(false)).headers.get("location")).toBe(`${link}/`)
})

it("a file in a storage the app does not have is not there", async () => {
  defineApp({ ...academyApp, storages: () => ({ seed: seedFiles }) })

  await expect(
    fileLinkFor(database, who.kwaku, recordId, reference)
  ).rejects.toBeInstanceOf(FileNotFoundError)

  for (const content of [false, true]) {
    await expect(open(content)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404")
  }
})

it("the bytes of a file never run as the app", async () => {
  defineApp({ ...academyApp, storages: () => ({ uploadthing: store }) })

  const answer = await open(true)

  expect(await answer.text()).toBe(SCRIPT)
  expect(answer.headers.get("content-type")).toBe("image/svg+xml")
  expect(answer.headers.get("x-content-type-options")).toBe("nosniff")
  expect(answer.headers.get("content-security-policy")).toBe("sandbox")
})
