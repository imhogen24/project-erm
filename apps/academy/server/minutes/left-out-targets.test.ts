import { afterAll, expect, it, vi } from "vitest"

import { screenLink } from "@/lib/minutes/record-link"
import { refused } from "@/server/phases/testing"
import {
  createResearchWorld,
  NOT_FEASIBLE,
} from "@/server/phases/testing-research"

import { createMinutes } from "./create-minutes"
import { readMinutes } from "./read-minutes"
import { saveMinutes } from "./save-minutes"

vi.setConfig({ testTimeout: 30_000 })

const world = createResearchWorld()

afterAll(async () => {
  await world.database.pool.end()
})

const chapter = (id: string) => screenLink(`04H-${id}`)

it("minutes offer the chapters the thesis has, and none that is left out", async () => {
  const { id: projectId, kwaku } = await world.begin()
  const ctx = world.ctx(kwaku)

  await world.submitP5(NOT_FEASIBLE)
  await world.thesisOnly()

  const { id: minutesId } = await createMinutes({
    ctx,
    input: { projectId, workbook: "04H", form: "MIN_BLANK_PAD" },
  })

  const link = async (to: string) => {
    const { values, savedAt } = await readMinutes({
      ctx,
      input: { projectId, minutesId },
    })

    return saveMinutes({
      ctx,
      input: {
        projectId,
        minutesId,
        values: {
          ...Object.fromEntries(
            Object.entries(values).filter(([key]) => !key.startsWith("last"))
          ),
          decisions: [{ decision: "Write it", link: to }],
        },
        expectedSavedAt: new Date(savedAt),
      },
    })
  }

  const { targets } = await readMinutes({
    ctx,
    input: { projectId, minutesId },
  })

  const links = targets.map((target) => target.link)

  expect(links).toContain(chapter("CH-06"))
  expect(links).toContain(chapter("CH-09"))
  expect(links).not.toContain(chapter("CH-07"))
  expect(links).not.toContain(chapter("CH-08"))

  expect(await refused(link(chapter("CH-07")))).toContain(
    "Pick a record from the list."
  )
  await expect(link(chapter("CH-06"))).resolves.toBeDefined()
})
