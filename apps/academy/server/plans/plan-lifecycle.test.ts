import { InngestTestEngine } from "@inngest/test"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createFakeTransport } from "@imhogen/engine/email"
import {
  emailLog,
  notifications,
  phaseSubmissions,
  projectPhases,
  projects,
  workspaces,
} from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { startPayment } from "@/server/closing-fee/start-payment"
import { createClosingChargesRun } from "@/server/inngest/closing-charges-run"
import { approvePhase, sendBackPhase } from "@/server/phases/decide-phase"
import { createReviewWorld } from "@/server/phases/testing"
import { createPortfolioWorld } from "@/server/portfolio/testing"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { inviteStudent } from "@/server/projects/invite"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { checkLimit } from "@/server/workspaces/check-limit"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { closingFeeOf } from "@/server/workspaces/closing-fee"
import { hasWatermark } from "@/server/workspaces/watermark"

import { notifyEndingPlans } from "./notify-ending"
import { createPlanWorld, DAY, SPLIT, WHOLE } from "./testing"

const world = createPlanWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const at = (day: string, hour = 10) =>
  new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`)

describe("plan end notices in the hourly job", () => {
  beforeEach(async () => {
    await world.begin()
  })

  it("sends each of the three notices once to owner and active PL, skips weekends, handles concurrency, and resets when weeks are added", async () => {
    const team = await world.begin()
    const transport = createFakeTransport()

    // Make Abla both owner and PL of project 1, Yaw PL of project 2, Adjoa just a member.
    await world.put(team.id, { plan: "capstone_pro", planEndsOn: "2027-04-25" })
    const p1 = await world.startProject(team.abla, team.id)
    const p2 = await world.startProject(team.yaw, team.id)

    expect(p1).toBeTruthy()
    expect(p2).toBeTruthy()

    const runAt = (when: Date, withProvider = false) =>
      new InngestTestEngine({
        function: createClosingChargesRun({
          database: () => database,
          provider: () => (withProvider ? world.provider() : undefined),
          transport,
          now: () => when,
        }),
      }).execute()

    // 15 days before (Sat 10 Apr) and before 9:00 on Mon 12 Apr -> nothing.
    expect((await runAt(at("2027-04-10", 10))).result).toMatchObject({
      planNotices: 0,
    })
    expect((await runAt(at("2027-04-12", 8))).result).toMatchObject({
      planNotices: 0,
    })

    // Weekend inside the window (Sun 11 Apr, 14 days left) -> nothing.
    expect((await runAt(at("2027-04-11", 10))).result).toMatchObject({
      planNotices: 0,
    })

    // Two overlapping runs on Mon 12 Apr (13 days left, "first") with NO provider!
    const [r1, r2] = await Promise.all([
      notifyEndingPlans({
        ctx: { database, transport },
        now: at("2027-04-12", 10),
      }),
      notifyEndingPlans({
        ctx: { database, transport },
        now: at("2027-04-12", 10),
      }),
    ])

    expect(r1.planNotices + r2.planNotices).toBe(1)

    // Repeat inside first window (Wed 14 Apr, Tue 20 Apr) -> nothing more.
    expect((await runAt(at("2027-04-14", 10))).result).toMatchObject({
      planNotices: 0,
    })

    // Second window (Thu 22 Apr, 3 days left) -> sends once.
    expect((await runAt(at("2027-04-22", 10))).result).toMatchObject({
      planNotices: 1,
    })
    expect((await runAt(at("2027-04-23", 10))).result).toMatchObject({
      planNotices: 0,
    })

    // Ended window (Mon 26 Apr, 1 day after) -> sends once.
    expect((await runAt(at("2027-04-26", 10))).result).toMatchObject({
      planNotices: 1,
    })
    expect((await runAt(at("2027-04-27", 10))).result).toMatchObject({
      planNotices: 0,
    })

    // Verify bell lines: Abla (owner + PL) gets 3 (not 6!), Yaw (active PL) gets 3,
    // Adjoa & Kwame (not owner, not PL) get 0 plan notices.
    const bells = await database
      .select()
      .from(notifications)
      .where(inArray(notifications.kind, ["plan_ending", "plan_ended"]))

    for (const personId of [team.abla, team.yaw]) {
      const own = bells.filter((each) => each.personId === personId)

      expect(own.filter((each) => each.kind === "plan_ending")).toHaveLength(2)
      expect(own.filter((each) => each.kind === "plan_ended")).toHaveLength(1)
    }

    for (const personId of [team.adjoa, team.kwame]) {
      expect(bells.filter((each) => each.personId === personId)).toHaveLength(0)
    }

    // Verify emails: 3 per recipient = 6 total, naming workspace, last day, four changes, Plan link.
    expect(transport.sent).toHaveLength(6)

    const endingEmail = transport.sent[0]!

    expect(endingEmail.subject).toContain("Cassava Washer Team 2026")
    expect(endingEmail.subject).toContain("25 Apr 2027")
    expect(endingEmail.text).toContain("1 active project")
    expect(endingEmail.text).toContain("watermark")
    expect(endingEmail.text).toContain("closing fee")
    expect(endingEmail.text).toContain("Nothing is lost")
    expect(endingEmail.text).toContain(`/w/${team.id}/plan`)

    const endedEmail = transport.sent.at(-1)!

    expect(endedEmail.subject).toContain("ended on 25 Apr 2027")
    expect(endedEmail.text).toContain("Nothing was lost")
    expect(endedEmail.text).toContain(`/w/${team.id}/plan`)

    // Now test adding weeks: reset to 10 Apr with endsOn 25 Apr, send first notice,
    // then extend to 15 Aug -> old last day sends nothing more, new last day sends again.
    const secondWorkspace = await world.addWorkspace(
      team.abla,
      "Extended Team 2026"
    )

    await world.put(secondWorkspace, {
      plan: "capstone_pro",
      planEndsOn: "2027-04-25",
    })
    expect((await runAt(at("2027-04-12", 10))).result).toMatchObject({
      planNotices: 1,
    })

    // Add 16 weeks (extends to 15 Aug 2027).
    await world.put(secondWorkspace, {
      plan: "capstone_pro",
      planEndsOn: "2027-08-15",
    })

    // On 22 Apr and 26 Apr, old last day sends nothing!
    expect((await runAt(at("2027-04-22", 10))).result).toMatchObject({
      planNotices: 0,
    })
    expect((await runAt(at("2027-04-26", 10))).result).toMatchObject({
      planNotices: 0,
    })

    // On Mon 2 Aug (13 days before 15 Aug), new last day sends first notice!
    expect((await runAt(at("2027-08-02", 10))).result).toMatchObject({
      planNotices: 1,
    })
  })
})

describe("what changes when a plan ends with 3 projects and 6 students", () => {
  it("keeps existing projects and students open while refusing a 4th project and 7th student", async () => {
    const team = await world.begin()

    const s5 = await world.addPerson(
      "Kofi Five",
      "five@plan.example",
      "student"
    )

    const s6 = await world.addPerson("Ama Six", "six@plan.example", "student")

    const s7 = await world.addPerson(
      "Esi Seven",
      "seven@plan.example",
      "student"
    )

    await world.put(team.id, { plan: "capstone_pro", planEndsOn: "2027-04-25" })
    await addWorkspaceMember({
      ctx: ctx(team.abla),
      input: { workspaceId: team.id, personId: s5 },
    })
    await addWorkspaceMember({
      ctx: ctx(team.abla),
      input: { workspaceId: team.id, personId: s6 },
    })

    // Start 3 active projects while on Capstone Pro.
    const p1 = await world.startProject(team.abla, team.id)
    const p2 = await world.startProject(team.abla, team.id)
    const p3 = await world.startProject(team.abla, team.id)

    // Put 6 students on p1.
    for (const [person, role] of [
      [team.yaw, "DE"],
      [team.adjoa, "AN"],
      [team.kwame, "CA"],
      [s5, "TE"],
      [s6, "DE"],
    ] as const) {
      await world.joinProject(p1, team.abla, person, [role])
    }

    // End the plan yesterday (UTC).
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)

    await world.put(team.id, { plan: "capstone_pro", planEndsOn: yesterday })

    // Plan page shows over-limit message and ended note.
    const view = await world.read(team, team.abla, { now: new Date() })

    expect(view.inForce).toBe("academy_free")
    expect(view.activeProjects).toBe("3, Academy Free allows 1")
    expect(view.endNote?.kind).toBe("ended")

    // Watermark is back on screen PDFs; completenessCheck is refused.
    expect(await hasWatermark(database, p1)).toBe(true)

    const endedWorkspace = await world.workspaceOf(team.id)

    expect(() =>
      checkLimit({ workspace: endedWorkspace, limit: "completenessCheck" })
    ).toThrow(/does not include/)

    // Refuses a 4th project and inviting a 7th student.
    await expect(world.startProject(team.abla, team.id)).rejects.toThrow(
      /Academy Free allows 1 active project/
    )

    await expect(
      inviteStudent({
        ctx: ctx(team.abla),
        input: {
          projectId: p1,
          name: "Esi Seven",
          email: "seven@plan.example",
          roles: ["TE"],
        },
      })
    ).rejects.toThrow(/Academy Free allows 4 students in a team/)

    // All three stay open, and the seventh student is on none of them.
    const open = await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.status, "active"))

    expect(open.map(({ id }) => id)).toEqual(
      expect.arrayContaining([p1, p2, p3])
    )
    expect(await world.rolesOf(p1, s7)).toEqual([])
  })

  it("lets a team of six with three open projects save, submit and be approved", async () => {
    const review = createReviewWorld()
    const db = review.database

    try {
      const team = await review.setUp()

      await review.setWorkspace(team.workspace, { plan: "capstone_pro" })

      const others = [
        await review.start(team.kwaku, team.workspace),
        await review.start(team.kwaku, team.workspace),
      ]

      const more = [
        await review.addPerson("Kofi Five", "five@plan.example", "student"),
        await review.addPerson("Ama Six", "six@plan.example", "student"),
      ]

      for (const person of [team.yaw, ...more]) {
        await review.join(team.id, team.kwaku, person, ["TE"])
      }

      const six = [team.kwaku, team.esi, team.abena, team.yaw, ...more]

      const rolesNow = () =>
        Promise.all(six.map((person) => review.rolesOf(team.id, person)))

      const before = await rolesNow()

      for (const id of others) {
        await review.makeReady(id, team.kwaku, team.lecturer)
      }

      await review.setWorkspace(team.workspace, {
        plan: "capstone_pro",
        planEndsOn: new Date(Date.now() - 86_400_000)
          .toISOString()
          .slice(0, 10),
      })

      // Every screen of the first phase is saved, then submitted and approved.
      await review.submitted(team)
      await review.approve(team, team.lecturer)

      const [phase] = await db
        .select({ state: projectPhases.state })
        .from(projectPhases)
        .where(
          and(
            eq(projectPhases.projectId, team.id),
            eq(projectPhases.workbook, "02A")
          )
        )

      expect(phase?.state).toBe("approved")
      expect(before.every((roles) => roles.length > 0)).toBe(true)
      expect(await rolesNow()).toEqual(before)

      const states = await db
        .select({ status: projects.status })
        .from(projects)
        .where(inArray(projects.id, [team.id, ...others]))

      expect(states.map(({ status }) => status)).toEqual([
        "active",
        "active",
        "active",
      ])

      // The other two can still be written in.
      for (const id of others) {
        const saved = await review.save({ id }, team.kwaku, DESIGN_BRIEF, {
          primaryObjective: "Peel 150 kg/hr",
        })

        expect(saved.payload.primaryObjective).toBe("Peel 150 kg/hr")
      }
    } finally {
      await db.pool.end()
    }
  }, 60_000)
})

describe("closing fee grace period after a plan ends", () => {
  const portfolioWorld = createPortfolioWorld()

  afterAll(async () => {
    await portfolioWorld.database.pool.end()
  })

  it("allows final approval after the last day when submitted on time, unlocks clean copy and sharing, and demands the fee after a send-back or late submission", async () => {
    const team = await portfolioWorld.almostFinished()
    const db = portfolioWorld.database
    const pCtx = portfolioWorld.ctx
    const today = new Date()

    const dayStr = (offsetDays: number) =>
      new Date(today.getTime() + offsetDays * 86_400_000)
        .toISOString()
        .slice(0, 10)

    const [waiting] = await db
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, team.id),
          eq(phaseSubmissions.workbook, "02G"),
          isNull(phaseSubmissions.decision)
        )
      )

    const submissionId = waiting!.id

    // Plan ended 3 days ago, last phase submitted on the last day (3 days ago).
    await db
      .update(workspaces)
      .set({ plan: "capstone_pro", planEndsOn: dayStr(-3) })
      .where(eq(workspaces.id, team.workspace))
    await db
      .update(phaseSubmissions)
      .set({ submittedAt: new Date(`${dayStr(-3)}T12:00:00Z`) })
      .where(eq(phaseSubmissions.id, submissionId))

    // While waiting after the last day: nothing owed, Closing fee page names Capstone Pro,
    // thesis still has watermark until final approval unlocks it.
    expect(await closingFeeOf(db, team.id)).toBe("nothing_owed")
    expect(await hasThesisWatermark(db, team.id)).toBe(true)

    const feeView = await readClosingFee({
      ctx: pCtx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(feeView.state).toBe("nothing")
    expect(feeView.freeOf).toBe("Capstone Pro includes the closing fee.")

    // Give final approval -> succeeds, unlocks clean copy, portfolio can be shared!
    await approvePhase({
      ctx: pCtx(team.lecturer),
      input: { projectId: team.id, workbook: "02G", submissionId },
      checkClosingFee: true,
    })

    expect(await hasThesisWatermark(db, team.id)).toBe(false)
    expect(await closingFeeOf(db, team.id)).toBe("settled")

    await sharePortfolio({
      ctx: pCtx(team.kwaku),
      input: { projectId: team.id },
    })

    // Case 2: Submitted on time, sent back after last day, submitted again late -> fee owed!
    const team2 = await portfolioWorld.almostFinished()

    const [waiting2] = await db
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, team2.id),
          eq(phaseSubmissions.workbook, "02G"),
          isNull(phaseSubmissions.decision)
        )
      )

    await db
      .update(workspaces)
      .set({ plan: "capstone_pro", planEndsOn: dayStr(-5) })
      .where(eq(workspaces.id, team2.workspace))
    await db
      .update(phaseSubmissions)
      .set({ submittedAt: new Date(`${dayStr(-6)}T10:00:00Z`) })
      .where(eq(phaseSubmissions.id, waiting2!.id))

    await sendBackPhase({
      ctx: pCtx(team2.lecturer),
      input: {
        projectId: team2.id,
        workbook: "02G",
        submissionId: waiting2!.id,
        reason: "Fix chapter 5",
      },
      now: new Date(`${dayStr(-2)}T10:00:00Z`),
    })

    // Re-enter review with a late submission (today).
    await db
      .update(projectPhases)
      .set({ state: "in_review" })
      .where(
        and(
          eq(projectPhases.projectId, team2.id),
          eq(projectPhases.workbook, "02G")
        )
      )

    const [lateSub] = await db
      .insert(phaseSubmissions)
      .values({
        projectId: team2.id,
        workbook: "02G",
        submittedBy: team2.kwaku,
        submittedAt: today,
        checkResults: [],
        limitValues: {},
      })
      .returning()

    expect(await closingFeeOf(db, team2.id)).toBe("owed")
    await expect(
      approvePhase({
        ctx: pCtx(team2.lecturer),
        input: {
          projectId: team2.id,
          workbook: "02G",
          submissionId: lateSub!.id,
        },
        checkClosingFee: true,
      })
    ).rejects.toThrow(/closing fee/i)

    // Case 3: Refunded plan (back on Academy Free) covers nothing even for an early submission!
    await db
      .update(workspaces)
      .set({ plan: "academy_free", planEndsOn: null })
      .where(eq(workspaces.id, team2.workspace))
    await db
      .update(phaseSubmissions)
      .set({ submittedAt: new Date(`${dayStr(-6)}T10:00:00Z`) })
      .where(eq(phaseSubmissions.id, lateSub!.id))

    expect(await closingFeeOf(db, team2.id)).toBe("owed")
  })
})

it("still names the running plan on the page Closing fee after the final approval", async () => {
  const finishing = createPortfolioWorld()

  try {
    const { id, workspace, kwaku, lecturer } = await finishing.almostFinished()

    await finishing.setWorkspace(workspace, { plan: "capstone_pro" })

    const freeOf = async () =>
      (
        await readClosingFee({
          ctx: finishing.ctx(kwaku),
          input: { projectId: id },
        })
      ).freeOf

    expect(await freeOf()).toBe("Capstone Pro includes the closing fee.")

    const [waiting] = await finishing.database
      .select({ id: phaseSubmissions.id })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, id),
          eq(phaseSubmissions.workbook, "02G"),
          isNull(phaseSubmissions.decision)
        )
      )

    await approvePhase({
      ctx: finishing.ctx(lecturer),
      input: { projectId: id, workbook: "02G", submissionId: waiting!.id },
      checkClosingFee: true,
    })

    expect(await closingFeeOf(finishing.database, id)).toBe("settled")
    expect(await freeOf()).toBe("Capstone Pro includes the closing fee.")
  } finally {
    await finishing.database.pool.end()
  }
})

describe("leftover fixes from earlier issues", () => {
  it("clears unread project closing_fee_asked notifications when a plan settles", async () => {
    const team = await world.begin()
    const projectId = await world.startProject(team.abla, team.id)

    await world.joinProject(projectId, team.abla, team.yaw, ["DE"])
    await database.insert(projectPhases).values({
      projectId,
      workbook: "02G",
      state: "open",
      openedAt: DAY,
    })

    // Split the project's closing fee so Yaw gets an unread closing_fee_asked bell.
    await startPayment({
      ctx: ctx(team.abla),
      input: { projectId, choice: { bought: "project", how: "split" } },
      now: DAY,
    })

    const before = await database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.projectId, projectId),
          eq(notifications.kind, "closing_fee_asked"),
          isNull(notifications.readAt)
        )
      )

    expect(before.length).toBeGreaterThan(0)

    // Settle a plan for the workspace -> project's unread share requests are marked read!
    await world.start(team, WHOLE)
    await world.settle(team, team.abla)

    const after = await database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.projectId, projectId),
          eq(notifications.kind, "closing_fee_asked"),
          isNull(notifications.readAt)
        )
      )

    expect(after).toEqual([])
    expect(emailLog).toBeTruthy()
  })

  it("purchaseOf prefers the open purchase over a settled one started at the same time", async () => {
    const team = await world.begin()

    await world.start(team, WHOLE, { now: DAY })
    await world.settle(team, team.abla, { now: DAY })

    // Start a second purchase at the exact same timestamp DAY.
    await world.start(team, SPLIT, { now: DAY })

    const picked = await world.purchaseOf(team.id)

    expect(picked.settledAt).toBeNull()
    expect(picked.endedAt).toBeNull()
    expect(picked.isSplit).toBe(true)
  })
})
