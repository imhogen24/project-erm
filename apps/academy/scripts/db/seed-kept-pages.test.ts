import { eq } from "drizzle-orm"
import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { people, projects } from "@/db/schema"
import { closeOpened } from "@/server/kept-pages/keep-page"
import { readProjectHere } from "@/server/kept-pages/may-open"
import { readKept } from "@/server/kept-pages/read-kept"

import { withSamples } from "./all-samples"
import { openedScreens, pinnedPages, seedKeptPages } from "./seed-kept-pages"
import { seed } from "./seed-users"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const database = createTestDatabase()

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([]))
})

afterAll(async () => {
  await database.pool.end()
})

const idOf = async (email: string) =>
  (await database.select().from(people).where(eq(people.email, email)))[0]!.id

it("gives Esi three open screens and two pins, and leaves what she closed closed", async () => {
  const ctx = { database, actor: await idOf("design.lead@university.example") }

  const [project] = await database
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.requestId, "IGA-2026-006"))

  const projectId = project!.id

  const kept = async () => {
    const { open, pins } = await readKept({
      ctx,
      here: await readProjectHere(ctx, projectId),
    })

    return [open, pins].map((pages) => pages.map(({ key }) => key))
  }

  const pinned = pinnedPages.map(({ key }) => key)

  expect(await kept()).toEqual([openedScreens, pinned])

  await closeOpened({
    ctx,
    input: { projectId, kind: "screen", key: openedScreens[0]! },
  })
  await seedKeptPages(database, idOf)

  expect(await kept()).toEqual([openedScreens.slice(1), pinned])
})
