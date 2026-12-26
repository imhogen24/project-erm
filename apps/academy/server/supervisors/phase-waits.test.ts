import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { TOO_EARLY } from "@/lib/replacement-fields"
import { refused } from "@/server/phases/testing"
import { EFUA } from "@/server/projects/testing"

import { phaseWaits } from "./phase-waits"
import { createReplacementWorld, typed, type ReplacingTeam } from "./testing"

const world = createReplacementWorld()

const { database } = world

let team: ReplacingTeam

beforeEach(async () => {
  // The supervisor accepted on 10 December 2026.
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

// 4 January 2027 is a Monday.
const on = (day: string, hour = "10") =>
  new Date(`2027-01-${day}T${hour}:00:00Z`)

const waited = async (now: Date) =>
  (await phaseWaits(database, [team.id], now))
    .get(team.id)
    ?.map(({ phase, days }) => [phase, days])

const SILENT = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const saysSilent = (now: Date) =>
  refused(
    world.replace(
      team,
      team.ama,
      typed(SILENT, { reason: "no_answer", details: "Three emails, no reply" }),
      { now }
    )
  )

describe("how long a phase has waited, and whether the supervisor may be called silent", () => {
  it.each([
    ["Mon 4 Jan", "04", "Fri 8 Jan", "08", 4, false],
    ["Mon 4 Jan", "04", "Mon 11 Jan", "11", 5, true],
    ["Fri 8 Jan", "08", "Sun 10 Jan", "10", 0, false],
  ])(
    "submitted %s (%s), on %s (%s), is %i working days",
    async (_a, submitted, _b, today, days, isSilent) => {
      await world.submitted(team, on(submitted))

      expect(await waited(on(today))).toEqual([[1, days]])
      expect(await saysSilent(on(today))).toBe(
        isSilent ? "it was not refused" : TOO_EARLY
      )
    }
  )

  it("counts from the day a new supervisor accepted", async () => {
    await world.submitted(team, on("04"))
    await world.replace(team, team.ama, typed(EFUA), { now: on("05") })
    await world.accept(team.id, team.efua, on("06"))

    expect(await waited(on("11"))).toEqual([[1, 3]])
    expect(await saysSilent(on("11"))).toBe(TOO_EARLY)
    // The queue goes on showing the real day of submission.
    expect((await world.submissions(team))[0]!.submittedAt).toEqual(on("04"))
  })

  it("counts from the last submission of a phase that was sent back", async () => {
    await world.submitted(team, on("04"))
    await world.sendBack(team, team.lecturer, "Compare a motor", on("06"))

    expect(await waited(on("07"))).toBeUndefined()

    await world.signAll(team)
    await world.submit(team, team.kwaku, on("08"))

    expect(await waited(on("11"))).toEqual([[1, 1]])
    expect(await saysSilent(on("11"))).toBe(TOO_EARLY)
  })

  it("counts from the submission while nobody has accepted, and is not asked then", async () => {
    await world.submitted(team, on("04"))
    await world.replace(team, team.ama, typed(EFUA), { now: on("05") })

    expect(await waited(on("11"))).toEqual([[1, 5]])
    // Choosing someone else asks for no reason, so none is looked at.
    expect(await saysSilent(on("08"))).toBe("it was not refused")
  })

  it("starts at zero for someone who supervised before and is asked again", async () => {
    await world.submitted(team, on("04"))
    await world.replace(team, team.ama, typed(EFUA), { now: on("05") })
    await world.accept(team.id, team.efua, on("06"))

    const lecturer = await world.emailOf(team.lecturer)

    await world.replace(
      team,
      team.ama,
      typed({ ...lecturer, title: "Senior Lecturer" }),
      { now: on("07") }
    )

    expect(await waited(on("11"))).toEqual([[1, 5]])

    await world.accept(team.id, team.lecturer, on("08"))

    expect(await waited(on("11"))).toEqual([[1, 1]])
  })

  it("is too early once the supervisor decided the phase meanwhile", async () => {
    await world.submitted(team, on("04"))
    await world.approve(team, team.lecturer, { now: on("11", "11") })

    expect(await saysSilent(on("11", "12"))).toBe(TOO_EARLY)
    expect(await world.replacementsOf(team)).toEqual([])
  })
})
