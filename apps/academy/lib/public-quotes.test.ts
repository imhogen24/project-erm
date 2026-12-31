import { createServer, type AddressInfo, type Socket } from "node:net"

import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { createDatabase } from "@/db"
import { appFeedback } from "@/db/schema"
import { createWorld, NOW, type People } from "@/server/projects/testing"
import { withDatabase } from "@/server/database"

import {
  hasPublicQuotes,
  leaveWithoutQuotes,
  publicQuotes,
} from "./public-quotes"

const world = createWorld()

const { database } = world

let who: People

beforeEach(async () => {
  who = await world.setUp()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterAll(async () => {
  await database.pool.end()
})

// What Next.js reads to answer 404, or to lead on.
const answered = (personId?: string) =>
  leaveWithoutQuotes(database, personId).catch(
    (error: { digest?: string }) => error.digest
  )

it("without a quote leads somebody signed in on, and is Page not found for a visitor", async () => {
  expect(await answered(who.kwaku)).toContain(";/feedback/give;307")
  expect(await answered()).toBe("NEXT_HTTP_ERROR_FALLBACK;404")
})

it("knows of the first quote and of the last one, with nothing kept in between", async () => {
  const projectId = await world.start(who.kwaku, who.workspace)

  const read = () =>
    withDatabase(
      () => database,
      async () => [await hasPublicQuotes(), (await publicQuotes()).length]
    )

  expect(await read()).toEqual([false, 0])
  await database.insert(appFeedback).values({
    formId: crypto.randomUUID(),
    personId: who.kwaku,
    role: "student",
    projectId,
    part: "product_design",
    rating: 5,
    worksWell: "It works.",
    toImprove: "",
    allowsQuote: true,
    reviewedBy: who.ama,
    reviewedAt: NOW,
    quote: "It works.",
    publishedBy: who.ama,
    publishedAt: NOW,
  })
  expect(await read()).toEqual([true, 1])
  await database.delete(appFeedback)
  expect(await read()).toEqual([false, 0])
})

it("says there is none when the database is not there", async () => {
  const refuses = () => {
    throw new Error("No connection")
  }

  expect(await withDatabase(refuses, () => hasPublicQuotes())).toBe(false)
})

it("waits two seconds at most for a database that never answers", async () => {
  const sockets: Socket[] = []
  const silent = createServer((socket) => sockets.push(socket))

  await new Promise<void>((resolve) => {
    silent.listen(0, "127.0.0.1", resolve)
  })

  // SAFETY: a server that listens on a port has an address with that port.
  const { port } = silent.address() as AddressInfo
  const hangs = createDatabase(`postgres://nobody@127.0.0.1:${port}/none`)
  const start = Date.now()

  expect(
    await withDatabase(
      () => hangs,
      () => hasPublicQuotes()
    )
  ).toBe(false)
  expect(Date.now() - start).toBeLessThan(4000)

  for (const socket of sockets) {
    socket.destroy()
  }

  silent.close()
})
