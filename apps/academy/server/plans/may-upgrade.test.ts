import { eq } from "drizzle-orm"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import { workspaceMembers, workspaces } from "@/db/schema"
import { plansOnSale, type PaidPlan } from "@/lib/plan-prices"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { mayUpgrade } from "./may-upgrade"
import { createPlanWorld, DAY, SPLIT } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPlanWorld()

const { database, ctx } = world

afterEach(() => {
  vi.unstubAllEnvs()
  plansOnSale.capstone_pro = false
})

afterAll(async () => {
  await database.pool.end()
})

const asks = async (workspaceId: string, personId: string) => {
  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))

  const members = await database
    .select()
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, workspaceId))

  return mayUpgrade({
    ctx: ctx(personId),
    input: {
      workspace: workspace!,
      role: members.find((each) => each.personId === personId)!.role,
    },
    now: DAY,
  })
}

describe("Upgrade in the menu", () => {
  it("is for the student who may buy, and not for another member", async () => {
    const team = await world.begin()

    expect(await asks(team.id, team.abla)).toBe(true)
    expect(await asks(team.id, team.yaw)).toBe(false)
  })

  it("is not for a supervisor, also in a workspace of their own", async () => {
    const team = await world.begin()

    const { id } = await createWorkspace({
      ctx: ctx(team.lecturer),
      input: { name: "Quaye Teams 2026" },
    })

    expect(await asks(id, team.lecturer)).toBe(false)
  })

  it.each<[PaidPlan, string | null, boolean]>([
    ["capstone_pro", "2027-04-25", true],
    // It ended, so the workspace is on Academy Free.
    ["studio_ai", "2026-12-01", true],
    // Only more weeks of the same plan, which is no better one.
    ["studio_ai", "2027-04-25", false],
    // Given without an end, so nothing can be bought.
    ["capstone_pro", null, false],
  ])("on %s until %s is %s", async (plan, planEndsOn, there) => {
    const team = await world.begin()

    await world.put(team.id, { plan, planEndsOn })
    expect(await asks(team.id, team.abla)).toBe(there)
  })

  it("is on the live app only while a better plan is on sale", async () => {
    const team = await world.begin()

    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_abc123")
    expect(await asks(team.id, team.abla)).toBe(false)

    plansOnSale.capstone_pro = true
    expect(await asks(team.id, team.abla)).toBe(true)

    await world.put(team.id, { plan: "capstone_pro", planEndsOn: "2027-04-25" })
    expect(await asks(team.id, team.abla)).toBe(false)
  })

  it("goes once money has counted for a purchase", async () => {
    const team = await world.begin()

    await world.start(team, SPLIT)
    expect(await asks(team.id, team.abla)).toBe(true)

    await world.settle(team, team.yaw, { what: "share" })
    expect(await asks(team.id, team.abla)).toBe(false)
  })
})
