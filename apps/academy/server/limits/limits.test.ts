import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projectLimits } from "@/db/schema"
import { limitsPath } from "@/lib/project-paths"
import { createReviewWorld, refused, type Team } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { readLimits } from "./read-limits"

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.quiet()
})

afterAll(async () => {
  await database.pool.end()
})

const read = (actor: string, projectId = team.id) =>
  readLimits({ ctx: ctx(actor), input: { projectId } })

const stored = () =>
  database
    .select()
    .from(projectLimits)
    .where(eq(projectLimits.projectId, team.id))

describe("the limits of a project", () => {
  it("start as the list says, and nothing is stored until one changes", async () => {
    const { limits, mayChange } = await read(team.kwaku)

    expect(mayChange).toBe(false)
    expect(
      limits.map(({ name, value, usedIn, lastChanged }) => [
        name,
        value,
        usedIn.map(({ phase }) => phase),
        lastChanged,
      ])
    ).toEqual([
      [
        "Budget cap",
        null,
        [
          "P2 Concepts",
          "P3 Layout and calculations",
          "P5 Parts list and drawings",
        ],
        undefined,
      ],
      [
        "Maximum dry mass",
        null,
        ["P3 Layout and calculations", "P5 Parts list and drawings"],
        undefined,
      ],
      [
        "Minimum safety factor",
        2,
        ["P3 Layout and calculations", "P4 Simulation"],
        undefined,
      ],
      ["Minimum Believe score", 0.8, ["P2 Concepts"], undefined],
      ["Minimum first natural frequency", 30, ["P4 Simulation"], undefined],
      ["Mesh change limit", 5, ["P4 Simulation"], undefined],
      ["Hand calculation difference limit", 5, ["P4 Simulation"], undefined],
      ["Prototype budget cap", null, ["P6 Prototype and tests"], undefined],
      ["Maximum build hours", 50, ["P6 Prototype and tests"], undefined],
    ])
    expect(await stored()).toEqual([])
    expect((await read(team.lecturer)).mayChange).toBe(true)
  })

  it("are read once, so a value never goes with another change's date and name", async () => {
    await world.setLimit(team, "budget_cap", "4200")

    const query = vi.spyOn(database.pool, "query")

    await read(team.kwaku)

    const reads = query.mock.calls.filter((call) =>
      JSON.stringify(call[0]).includes('from \\"project_limits\\"')
    )

    query.mockRestore()
    expect(reads).toHaveLength(1)
  })

  it("of a new process line hold the balance closure limit and seasonal margin", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const id = await world.start(team.kwaku, team.workspace, {
      title: "Line",
      output: "new_line",
    })

    expect((await read(team.kwaku, id)).limits).toEqual([
      {
        key: "balance_closure_limit",
        name: "Balance closure limit",
        unit: "%",
        rule: "at_most",
        startsOn: 0.5,
        range: { from: 0.1, to: 5 },
        tracks: ["AC-PR-B"],
        value: 0.5,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P3 Flow, mass and energy",
            checks: [
              "CHK-03 Mass balance closed",
              "CHK-04 Streams match the design basis",
              "CHK-05 Energy balance closed",
            ],
          },
        ],
      },
      {
        key: "seasonal_margin",
        name: "Seasonal margin",
        unit: "%",
        rule: "at_least",
        startsOn: 15,
        range: { from: 1, to: 100 },
        tracks: ["AC-PR-B"],
        value: 15,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P3 Flow, mass and energy",
            checks: [
              "CHK-07 Peak case carries the seasonal margin",
            ],
          },
        ],
      },
      {
        key: "site_power_supply",
        name: "Site power supply",
        unit: "kVA",
        rule: "at_most",
        startsOn: null,
        tracks: ["AC-PR-B"],
        value: null,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P4 Equipment and utilities",
            checks: [
              "CHK-05 Peak power within the site supply",
            ],
          },
        ],
      },
      {
        key: "site_water_supply",
        name: "Site water supply",
        unit: "m³/hr",
        rule: "at_most",
        startsOn: null,
        tracks: ["AC-PR-B"],
        value: null,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P4 Equipment and utilities",
            checks: [
              "CHK-06 Peak water within the site supply",
            ],
          },
        ],
      },
      {
        key: "peak_startup_factor",
        name: "Peak startup factor",
        rule: "at_least",
        startsOn: 1.15,
        range: { from: 1, to: 3 },
        tracks: ["AC-PR-B"],
        value: 1.15,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P4 Equipment and utilities",
            checks: [
              "CHK-05 Peak power within the site supply",
              "CHK-06 Peak water within the site supply",
              "CHK-07 Utility infrastructure locked and big enough",
            ],
          },
        ],
      },
      {
        key: "water_storage_time",
        name: "Water storage time",
        unit: "hours",
        rule: "at_least",
        startsOn: 6,
        range: { from: 1, to: 72 },
        tracks: ["AC-PR-B"],
        value: 6,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P4 Equipment and utilities",
            checks: [
              "CHK-07 Utility infrastructure locked and big enough",
            ],
          },
        ],
      },
      {
        key: "generator_size_factor",
        name: "Generator size factor",
        rule: "at_least",
        startsOn: 1.25,
        range: { from: 1, to: 3 },
        tracks: ["AC-PR-B"],
        value: 1.25,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P4 Equipment and utilities",
            checks: [
              "CHK-07 Utility infrastructure locked and big enough",
            ],
          },
        ],
      },
      {
        key: "spare_plc_channels",
        name: "Spare PLC channels",
        unit: "%",
        rule: "at_least",
        startsOn: 20,
        range: { from: 1, to: 100 },
        tracks: ["AC-PR-B"],
        value: 20,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P5 Controls and hazards",
            checks: ["CHK-06 Enough spare PLC channels, on backup power"],
          },
        ],
      },
      {
        key: "min_maintenance_clearance",
        name: "Minimum maintenance clearance",
        unit: "m",
        rule: "at_least",
        startsOn: 1.2,
        range: { from: 0.5, to: 5 },
        tracks: ["AC-PR-A", "AC-PR-B"],
        value: 1.2,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P6 Layout and simulation",
            checks: ["CHK-01 Every zone has room for maintenance"],
          },
        ],
      },
      {
        key: "simulation_error_limit",
        name: "Simulation error limit",
        unit: "%",
        rule: "at_most",
        startsOn: 5,
        range: { from: 0.1, to: 5 },
        tracks: ["AC-PR-A", "AC-PR-B"],
        value: 5,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P6 Layout and simulation",
            checks: [
              "CHK-05 Simulation matches real or design data",
              "CHK-06 Scenarios reach the target throughput",
            ],
          },
        ],
      },
      {
        key: "target_throughput",
        name: "Target throughput",
        unit: "kg/hr",
        rule: "at_least",
        startsOn: null,
        tracks: ["AC-PR-A", "AC-PR-B"],
        value: null,
        lastChanged: undefined,
        usedIn: [
          {
            phase: "P6 Layout and simulation",
            checks: ["CHK-06 Scenarios reach the target throughput"],
          },
        ],
      },
      expect.objectContaining({
        key: "min_twi_steps",
        value: 8,
        usedIn: [
          {
            phase: "P7 Standard work",
            checks: ["CHK-02 Work steps complete with visuals"],
          },
        ],
      }),
      expect.objectContaining({
        key: "min_walkthrough_reviews",
        value: 1,
        usedIn: [
          {
            phase: "P7 Standard work",
            checks: ["CHK-05 Walkthrough corrections closed"],
          },
        ],
      }),
    ])
  })

  it("are not there for anyone who is not on the project", async () => {
    for (const actor of [team.ama, team.yaw]) {
      expect(await refused(read(actor))).toBe("Page not found")
    }
  })
})

describe("changing a limit", () => {
  it("keeps the old value, the new one, the reason, who and when, and tells the students", async () => {
    await world.setLimit(team, "budget_cap", "4,000", "First quote")
    await world.quiet()
    await world.setLimit(team, "budget_cap", "4200", "A second quote")

    const [cap] = (await read(team.kwaku)).limits

    expect(cap).toMatchObject({
      value: 4200,
      lastChanged: { at: NOW, by: "Dr. K. Mensah-Bonsu" },
    })
    expect(
      (await world.auditLines(team.id)).filter(
        ({ field }) => field === "limit.budget_cap"
      )
    ).toEqual([
      {
        action: "updated",
        field: "limit.budget_cap",
        oldValue: null,
        newValue: 4000,
        reason: "First quote",
      },
      {
        action: "updated",
        field: "limit.budget_cap",
        oldValue: 4000,
        newValue: 4200,
        reason: "A second quote",
      },
    ])

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "limit_changed",
          title: "Budget cap is now GHS 4,200",
          text: "Peeler: A second quote",
          path: limitsPath(team.id),
        },
      ])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([])
  })

  it("works during a review too", async () => {
    await world.submitted(team)

    expect(await refused(world.setLimit(team, "max_dry_mass", "70"))).toBe(
      "it was not refused"
    )
  })

  it("is refused for a value that is no number above 0, and without a reason", async () => {
    for (const value of ["", "0", "-1", "many"]) {
      expect(
        await refused(world.setLimit(team, "budget_cap", value))
      ).toContain("Enter a number above 0.")
    }

    expect(
      await refused(world.setLimit(team, "budget_cap", "4200", " "))
    ).toContain("Say why, so the team knows.")
    expect(
      await refused(world.setLimit(team, "budget_cap", "4200", "x".repeat(501)))
    ).toContain("Use at most 500 characters.")

    // One with a range takes nothing outside it, and both its ends.
    for (const value of ["", "0.5", "0.599999", "1.01", "80"]) {
      expect(
        await refused(world.setLimit(team, "min_believe_score", value))
      ).toContain("Enter a number from 0.60 to 1.")
    }

    expect(await refused(world.setLimit(team, "no_such", "4200"))).toBe(
      "This project has no such limit."
    )
    expect(await stored()).toEqual([])
  })

  it("is refused on a closed project, whose page has no button", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    expect(await refused(world.setLimit(team, "budget_cap", "4200"))).toBe(
      "This project is closed."
    )
    expect((await read(team.lecturer)).mayChange).toBe(false)
  })
})
