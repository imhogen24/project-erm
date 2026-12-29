import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projects } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { RESEARCH_VAULT } from "@/lib/tool-id"

import { whyNotLinked } from "./read-road"
import { readShownScreen } from "./shown-screen"
import type { Team } from "./testing"
import { at } from "./testing-marks"
import {
  createResearchWorld,
  FEASIBLE,
  NO_EVIDENCE,
  NOT_FEASIBLE,
} from "./testing-research"
import { closeResearch } from "./testing-research-closing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createResearchWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

// How each research project came to its thesis, and the chapters and hours that are left
// out then. A trial that failed is in failed-tests-research.test.ts.
const passes: [
  name: string,
  pass: () => Promise<void>,
  chapters: string[],
  hours: string,
][] = [
  [
    "an idea that is not feasible",
    async () => {
      await world.submitP5(NOT_FEASIBLE)
      await world.thesisOnly()
    },
    ["04H-CH-07", "04H-CH-08"],
    "5 of 5",
  ],
  [
    "too little evidence",
    async () => {
      await world.submitP5(NO_EVIDENCE)
      await world.thesisOnly(2, { usedUp: ["time"] })
    },
    ["04H-CH-07", "04H-CH-08"],
    "5 of 5",
  ],
  [
    "tests that disprove the idea",
    async () => {
      await world.submitP5(FEASIBLE)
      await world.approveAt(2)
      await world.submitP6("Refuted", 3)
      await world.thesisOnly(4, { workbook: "04F", usedUp: [] })
    },
    ["04H-CH-08"],
    "6 of 6",
  ],
]

describe("a team that may only write its thesis", () => {
  it.each(passes)(
    "gets its final approval after %s",
    async (_name, pass, leftOut, hours) => {
      await pass()

      const { screens, checks } = await closeResearch(database, {
        projectId: team.id,
        leader: team.kwaku,
        supervisor: team.lecturer,
        signers: [
          ["PL", team.kwaku],
          ["DE", team.esi],
          ["TE", team.abena],
        ],
        now: at(20),
      })

      expect(screens).toHaveLength(12 - leftOut.length)
      expect(screens.slice(0, 2)).toEqual(["04H-P8.1", "04H-P8.3"])

      for (const chapter of leftOut) {
        expect(screens).not.toContain(chapter)
      }

      expect(checks.map(([id]) => id)).toEqual([
        "G-8.1",
        "G-8.2",
        "G-8.3",
        "G-8.4",
        "T-1",
        "T-2",
      ])
      expect(checks[3]).toEqual(["G-8.4", hours])

      const [project] = await database
        .select({ status: projects.status })
        .from(projects)
        .where(eq(projects.id, team.id))

      expect(project!.status).toBe("completed")

      const { worked } = (await readShownScreen({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: RESEARCH_VAULT },
      }))!

      expect(tableOf(worked, "checklist").map(({ status }) => status)).toEqual([
        "Done",
        "Done",
        "Done",
        "Optional",
        "Done",
        "Done",
      ])
      // Such a project starts no design.
      expect(
        await whyNotLinked(database, { id: team.id, serviceTrack: "AC-RD" })
      ).toBeDefined()
    }
  )
})
