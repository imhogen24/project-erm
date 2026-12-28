import { afterAll, beforeEach, expect, it, vi } from "vitest"

import type { Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { createThesisWorld } from "@/server/thesis/testing-review"

import { inboxOf, seen } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createThesisWorld()

const { read } = inboxOf(world)

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await world.database.pool.end()
})

it("has one row for a thesis, with what waits and since the oldest of it", async () => {
  await world.write("CH-02")
  await world.write("CH-09")
  await world.handOver("CH-02", team.kwaku, at(30))
  await world.handOver("CH-09", team.kwaku, at(31))

  const thesis = async (person: string) =>
    (await read(person)).filter(({ kind }) => kind === "thesis").map(seen)

  expect(await thesis(team.lecturer)).toEqual([
    {
      what: "Review the thesis",
      path: `/projects/${team.id}/thesis`,
      text: "CH-02, CH-09",
      from: undefined,
      since: at(30),
      due: undefined,
    },
  ])
  expect(await thesis(team.kwaku)).toEqual([])

  // An edit takes a hand-over back.
  await world.write("CH-02", "Another word")
  expect(await thesis(team.lecturer)).toMatchObject([
    { text: "CH-09", since: at(31) },
  ])
  await world.write("CH-09", "Another word")
  expect(await thesis(team.lecturer)).toEqual([])
})
