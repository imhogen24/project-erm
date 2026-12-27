import { afterAll, beforeEach, expect, it, vi } from "vitest"

import { countReviews, listReviews } from "@/server/phases/read-reviews"
import type { Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"

import { reviewedChaptersOf } from "./reviewed-chapters"
import { createThesisWorld } from "./testing-review"
import { countWaitingTheses, handedTheses } from "./waiting-theses"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { ctx, write, handOver } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
  await write("CH-02")
  await write("CH-09")
  await handOver("CH-02", team.kwaku, at(30))
  await handOver("CH-09", team.kwaku, at(31))
})

afterAll(async () => {
  await world.database.pool.end()
})

// How many of the team's theses have something that waits, and the chapters that were
// read to say so, one list a reading. The menu says the same number.
async function counted() {
  const read: (readonly string[] | undefined)[] = []
  const handed = await handedTheses(world.database, [team.id])

  const waiting = await countWaitingTheses(
    world.database,
    handed,
    (database, project, only) => {
      read.push(only)

      return reviewedChaptersOf(database, project, only)
    }
  )

  expect(await inMenu()).toBe(waiting)

  return [waiting, ...read]
}

const inMenu = async () =>
  (await countReviews({ ctx: ctx(team.lecturer) })).waiting

it("stops at the first chapter that still waits", async () => {
  expect(await counted()).toEqual([1, ["02G-CH-09"]])

  await write("CH-09", "Another word")
  expect(await counted()).toEqual([1, ["02G-CH-09"], ["02G-CH-02"]])

  await write("CH-02", "Another word")
  expect(await counted()).toEqual([0, ["02G-CH-09"], ["02G-CH-02"]])
})

it("reads no chapter of a project with an answer", async () => {
  await world.log()
  await world.answerPoint()
  expect(await counted()).toEqual([1])

  // The page still names every chapter.
  const { theses } = await listReviews({ ctx: ctx(team.lecturer) })

  expect(theses[0]).toMatchObject({
    chapters: ["CH-02", "CH-09"],
    answers: ["FB-01"],
  })

  await world.noLonger["is not confirmed"]()
  expect(await inMenu()).toBe(0)
})
