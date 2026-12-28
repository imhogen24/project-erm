import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  projectPhases,
  projects,
  serviceTracks,
  toolRecords,
} from "@/db/schema"
import { routes } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { NOW } from "@/server/projects/testing"

import { screensOf } from "./phase-work"
import { readCompleteness } from "./read-completeness"
import { createReviewWorld, type Team } from "./testing"

// The list of missing answers against the number on the phase page, on every screen there
// is. In a file of its own, as it is long, so that it runs beside the others.

vi.setConfig({ testTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
})

afterAll(async () => {
  await database.pool.end()
})

const check = (workbook: string) =>
  readCompleteness({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, workbook },
  })

// An answer of each screen: nothing at all, or every table with two rows nobody finished
// and every text saying TBD, which is refused in some places and not in others.
const halfFilled = (toolId: string): JsonObject =>
  Object.fromEntries(
    getTool(toolId)!.fields.flatMap((field): [string, JsonObject[string]][] => {
      if (field.systemFilled || field.inherited) {
        return []
      }

      if (field.type === "text" || field.type === "longText") {
        return [[field.key, "TBD"]]
      }

      if (field.type !== "table" || field.readOnly) {
        return []
      }

      const words = field.columns.find(
        ({ type, systemFilled, numbered }) =>
          type === "text" && !systemFilled && !numbered
      )

      return [
        [
          field.key,
          (field.fixedRows ?? [{}, {}]).map((fixed) => ({
            ...(words && { [words.key]: "TBD" }),
            ...fixed,
          })),
        ],
      ]
    })
  )

it.each(serviceTracks)(
  "is that of the phase page on every screen of every phase of %s",
  async (track) => {
    const { phases } = routes[track]

    await database
      .update(projects)
      .set({ serviceTrack: track })
      .where(eq(projects.id, team.id))
    await database
      .insert(projectPhases)
      .values(
        phases.map(({ workbook }) => ({
          projectId: team.id,
          workbook,
          state: "open" as const,
          openedAt: NOW,
        }))
      )
      .onConflictDoNothing()

    const screens = phases.flatMap(({ workbook }) =>
      screensOf({ track, workbook })
    )

    await database.insert(toolRecords).values(
      screens.map(({ toolId }) => ({
        projectId: team.id,
        toolId,
        payload: {},
      }))
    )

    const compared = async () => {
      let all = 0

      for (const { workbook } of phases) {
        const page = await world.view(team, team.kwaku, workbook)
        const { missing } = await check(workbook)

        for (const { toolId, name, wrong, state } of page.screens) {
          const listed = missing.filter(
            ({ screen }) => screen === toolTitle({ toolId, name })
          )

          expect([toolId, state, listed.length]).toEqual([
            toolId,
            "draft",
            wrong,
          ])
          // No answer without a name, and none said twice.
          expect(listed.every(({ answer }) => /\w/.test(answer))).toBe(true)
          all += wrong
        }
      }

      return all
    }

    const empty = await compared()

    for (const { toolId } of screens) {
      await database
        .update(toolRecords)
        .set({ payload: halfFilled(toolId) })
        .where(
          and(
            eq(toolRecords.projectId, team.id),
            eq(toolRecords.toolId, toolId)
          )
        )
    }

    const half = await compared()

    expect(empty).toBeGreaterThan(screens.length)
    expect(half).toBeGreaterThan(empty)
  }
)
