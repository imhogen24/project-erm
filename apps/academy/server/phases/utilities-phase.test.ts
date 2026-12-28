import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { phaseSignatures } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import { createLinkedWorld } from "@/server/linked/testing"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"
import { changeLimit } from "@/server/limits/change-limit"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, withCell, type Team } from "@/server/phases/testing"
import {
  DEFICIT,
  EQUIPMENT_DEMAND,
  INFRASTRUCTURE,
  SITE_ADEQUACY,
  TOTAL_DEMAND,
  WITHIN_SUPPLY,
} from "@/lib/utility-balance"

vi.setConfig({ testTimeout: 60_000 })

const world = createLinkedWorld()

const { database, ctx } = world

const PHASE = "03D" as const

let team: Team

beforeEach(async () => {
  team = await world.openLine()
})

afterAll(async () => {
  await database.pool.end()
})

const shown = async (toolId: string, version?: string, actor = team.kwaku) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const page = (actor = team.kwaku) => world.view(team, actor, PHASE)

describe("CHK-02 before P4.1 is first saved (leftover QA fix)", () => {
  it("reports 0 of 5 and names UOP-01 to UOP-05 while P4.1 is Not started", async () => {
    const view = await page()
    const chk02 = view.checks.find(({ id }) => id === "CHK-02")

    expect(chk02).toMatchObject({
      found: "0 of 5",
      problem: "No machine for: UOP-01, UOP-02, UOP-03, UOP-04, UOP-05.",
    })
  })
})

describe("unset site supply limits", () => {
  it("shows Not set on P4.3 and asks the supervisor in CHK-05 and CHK-06", async () => {
    await world.fillList(team)

    // Use a fresh line without setting limits to test the initial unset state.
    const fresh = await world.openLine()

    const balanceScreen = await readShownScreen({
      ctx: ctx(fresh.kwaku),
      input: { projectId: fresh.id, toolId: SITE_UTILITY_BALANCE },
    })

    expect(balanceScreen!.worked[SITE_ADEQUACY]).toMatchObject([
      {
        utility: "Electrical Power",
        siteSupply: "Not set",
        spareMargin: "-",
        utilization: "-",
        result: "-",
      },
      {
        utility: "Process & CIP Water",
        siteSupply: "Not set",
        spareMargin: "-",
        utilization: "-",
        result: "-",
      },
    ])

    const view = await world.view(fresh, fresh.kwaku, PHASE)

    expect(view.checks.find(({ id }) => id === "CHK-05")?.problem).toBe(
      "The site power supply is not set. Ask your supervisor to set it."
    )
    expect(view.checks.find(({ id }) => id === "CHK-06")?.problem).toBe(
      "The site water supply is not set. Ask your supervisor to set it."
    )
  })
})

describe("approving P4, limit freezing, and version 1 history", () => {
  it("approves P4, opens P5, lists custom machines as Waiting, and freezes limits on approval", async () => {
    await world.fillList(team)
    await world.submitList(team, world.minutes(1))
    await world.approveList(team, world.minutes(2))

    // P5 opens and Linked projects lists EQ-02, EQ-05, EQ-07 as Waiting.
    expect(await world.shownOf(team)).toEqual([
      ["EQ-02", "waiting", true],
      ["EQ-05", "waiting", true],
      ["EQ-07", "waiting", true],
    ])

    const p5 = await world.view(team, team.kwaku, "03E")

    expect(p5.state).toBe("open")

    // Lowering site power supply to 75 after approval does not alter the approved P4.
    await changeLimit({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        limit: "site_power_supply",
        value: "75",
        reason: "Grid downgraded later",
      },
      now: world.minutes(3),
    })

    const approvedBalance = await shown(SITE_UTILITY_BALANCE)

    expect(approvedBalance.worked[SITE_ADEQUACY]).toMatchObject([
      {
        utility: "Electrical Power",
        siteSupply: "120",
        result: WITHIN_SUPPLY,
      },
      {
        utility: "Process & CIP Water",
        siteSupply: "6",
        result: WITHIN_SUPPLY,
      },
    ])

    const approvedPhase = await page()
    const chk05 = approvedPhase.checks.find(({ id }) => id === "CHK-05")

    expect(chk05).toMatchObject({
      found: "75.819 kVA",
      note: "44.181 below the supply",
    })
    expect(chk05?.problem).toBeUndefined()

    // Reopen P4 to change P4.1 (double EQ-04 qty to 2) -> now P4 follows new limits,
    // and version 1 keeps its original demand and limits.
    await world.reopenList(team)
    await world.editMachine(team, 3, { quantity: 2 })

    const reopenedBalance = await shown(SITE_UTILITY_BALANCE)

    // Installed kW rose by 2.2 (65.7 -> 67.9), and limit is now 75 -> Deficit.
    expect(reopenedBalance.worked[TOTAL_DEMAND]).toMatchObject([
      { demand: "Running", installedKw: "67.9" },
      { demand: "Peak", installedKw: "67.9" },
    ])
    expect(reopenedBalance.worked[SITE_ADEQUACY]).toMatchObject([
      { utility: "Electrical Power", siteSupply: "75", result: DEFICIT },
      { utility: "Process & CIP Water", siteSupply: "6", result: WITHIN_SUPPLY },
    ])

    // Version 1 keeps its original 65.7 kW installed, 75.819 kVA peak, and 120 kVA supply.
    const v1 = await shown(SITE_UTILITY_BALANCE, "1")

    expect(v1.worked[TOTAL_DEMAND]).toMatchObject([
      { demand: "Running", installedKw: "65.7", runningKw: "56.04" },
      { demand: "Peak", installedKw: "65.7", apparentKva: "75.819" },
    ])
    expect(v1.worked[SITE_ADEQUACY]).toMatchObject([
      {
        utility: "Electrical Power",
        siteSupply: "120",
        result: WITHIN_SUPPLY,
      },
      {
        utility: "Process & CIP Water",
        siteSupply: "6",
        result: WITHIN_SUPPLY,
      },
    ])
  })

  it("enforces permissions and exports PDFs with worked-out tables for P4.3 and P4.4", async () => {
    await world.fillList(team)

    // Supervisor can read, cannot edit. Strangers get Page not found.
    for (const toolId of [SITE_UTILITY_BALANCE, UTILITY_INFRA_CIVIL]) {
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => payload)
        )
      ).not.toBe("it was not refused")

      const supScreen = await shown(toolId, undefined, team.lecturer)

      expect(supScreen.recordId).toBeDefined()

      for (const stranger of [team.abena, team.ama]) {
        await expect(shown(toolId, undefined, stranger)).rejects.toMatchObject({
          code: "NOT_FOUND",
        })
      }

      // PDF content includes the worked-out tables.
      const pdf = await screenContent({
        ctx: ctx(team.kwaku),
        input: { recordId: supScreen.recordId! },
      })

      const text = JSON.stringify(pdf.content.sections)

      if (toolId === SITE_UTILITY_BALANCE) {
        expect(text).toContain("75.819")
        expect(text).toContain("Within supply")
        expect(text).toContain("63.2%")
      } else {
        expect(text).toContain("29.67")
        expect(text).toContain("94.774")
        expect(text).toContain("4 of 4")
      }
    }
  })

  it("saves a deficit draft but blocks phase submission", async () => {
    await world.fillList(team)
    await world.tickAll(team, team.kwaku, PHASE)

    // Set EQ-01 water to 3.5 -> draft saves, CHK-06 fails, submission blocked.
    await world.edit(team, team.kwaku, SITE_UTILITY_BALANCE, (payload) =>
      withCell(payload, EQUIPMENT_DEMAND, 0, { water: 3.5 })
    )

    const view = await page()

    expect(view.checks.find(({ id }) => id === "CHK-06")).toMatchObject({
      found: "6.44 m³/hr",
      problem:
        "The line needs 6.44 m³/hr at peak, 0.44 over the site water supply.",
    })
    expect(view.isComplete).toBe(false)

    // It is refused for the deficit alone. No one can sign work that is not complete, so
    // the signatures of this very work are put in here.
    await database.insert(phaseSignatures).values(
      (
        [
          ["PL", team.kwaku],
          ["DE", team.kwaku],
          ["AN", team.esi],
        ] as const
      ).map(([role, personId]) => ({
        projectId: team.id,
        workbook: PHASE,
        role,
        personId,
        signedAt: NOW,
        version: view.version,
      }))
    )
    expect(await refused(world.submit(team, team.kwaku, NOW, PHASE))).toBe(
      "This phase cannot be submitted yet."
    )
    expect((await page()).state).toBe("open")

    // Setting tank to 29 saves, CHK-07 fails naming INF-01.
    await world.edit(team, team.kwaku, UTILITY_INFRA_CIVIL, (payload) =>
      withCell(payload, INFRASTRUCTURE, 0, { sizedCapacity: 29 })
    )

    expect(
      (await page()).checks.find(({ id }) => id === "CHK-07")?.problem
    ).toBe("Too small for the peak: INF-01.")
  })

  it("follows P4.1 row additions and keeps existing load factors", async () => {
    await world.fillList(team)

    await world.edit(team, team.kwaku, EQUIPMENT_SCHEDULE, (payload) => ({
      ...payload,
      equipment: [
        ...tableOf(payload, "equipment"),
        {
          name: "Packaging Scale",
          unitOperations: "UOP-05",
          duty: "25 kg bags",
          material: "AISI 304 SS",
          unitPower: 0.5,
          quantity: 1,
          route: "Buy (OEM/COTS)",
        },
      ],
    }))

    const balanceScreen = await shown(SITE_UTILITY_BALANCE)
    const rows = tableOf(balanceScreen.worked, EQUIPMENT_DEMAND)

    expect(rows).toHaveLength(11)
    expect(rows[3]).toMatchObject({ id: "EQ-04", loadFactor: 0.85 })
    expect(rows[10]).toMatchObject({
      id: "EQ-11",
      name: "Packaging Scale",
      installedKw: "0.5",
      runningKw: "-",
    })
    expect((await page()).checks.find(({ id }) => id === "CHK-04")?.problem).toBe(
      "Not complete: EQ-11."
    )
  })
})
