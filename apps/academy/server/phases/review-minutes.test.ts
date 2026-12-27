import { and, asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  phaseChangeRequests,
  phaseSubmissions,
  projectPhases,
  workspaceLog,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { limitsPath } from "@/lib/project-paths"
import { readLimits } from "@/server/limits/read-limits"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { createMinutes } from "@/server/minutes/create-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { linkTargets } from "@/server/minutes/link-targets"
import { readMinutes } from "@/server/minutes/read-minutes"
import { saveMinutes } from "@/server/minutes/save-minutes"
import { createFinalWorld } from "@/server/minutes/testing-final"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { approvePhase } from "@/server/phases/decide-phase"
import { putVersionBack } from "@/server/phases/put-back"
import { readPhase } from "@/server/phases/read-phase"
import { phasesOf } from "@/server/phases/read-phases"
import { refused, type Team } from "@/server/phases/testing"
import { createTestsWorld, results } from "@/server/phases/testing-failed-tests"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"
import { holdConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

vi.setConfig({ testTimeout: 60_000 })

const world = createFinalWorld()

const {
  database,
  ctx,
  joinAs,
  completeDraft,
  finalize,
  setStatus,
  signOff,
  task,
} = world

const AFTER = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000)

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.quiet()
})

afterAll(async () => {
  await database.pool.end()
})

const toggle = (
  actor: string,
  required: boolean,
  reason = "Every review in this course needs written minutes.",
  projectId = team.id,
  now = NOW
) =>
  changeReviewMinutesSetting({
    ctx: ctx(actor),
    input: { projectId, required, reason },
    now,
  })

const limits = (actor: string, projectId = team.id) =>
  readLimits({ ctx: ctx(actor), input: { projectId } })

const phase = (actor: string, workbook = "02A", projectId = team.id) =>
  readPhase({ ctx: ctx(actor), input: { projectId, workbook } })

describe("the workspace setting on Limits", () => {
  it("starts off, lets the confirmed supervisor switch it on and off, and lets the student owner only switch it on", async () => {
    // Everyone on the project sees it; confirmed supervisor and student workspace owner
    // can switch it on.
    expect((await limits(team.lecturer)).approval).toEqual({
      workspaceName: "Capstone",
      required: false,
      lastChanged: undefined,
      mayChange: true,
    })
    expect((await limits(team.kwaku)).approval.mayChange).toBe(true)
    expect((await limits(team.esi)).approval.mayChange).toBe(false)

    const observer = await joinAs(team, "Observer Person", "Observer")
    const mentor = await joinAs(team, "Mentor Person", "Mentor")

    expect((await limits(observer)).approval.mayChange).toBe(false)
    expect((await limits(mentor)).approval.mayChange).toBe(false)

    // Outsider and IMHOGEN staff get Page not found.
    for (const outsider of [team.yaw, team.ama]) {
      expect(await refused(limits(outsider))).toBe("Page not found")
      expect(await refused(toggle(outsider, true))).toBe("Page not found")
    }

    // Other student, observer, mentor cannot switch it on.
    for (const blocked of [team.esi, observer, mentor]) {
      expect(await refused(toggle(blocked, true))).toBe(
        "Only the workspace's owner or the supervisor can change this."
      )
    }

    // Student workspace owner switches it on.
    await toggle(team.kwaku, true, "Keep a written log of each gate review.")

    const afterOn = (await limits(team.kwaku)).approval

    expect(afterOn).toMatchObject({
      required: true,
      lastChanged: { at: NOW, by: "Kwaku Boateng" },
      mayChange: false,
    })
    expect((await limits(team.lecturer)).approval.mayChange).toBe(true)

    // No student (not even workspace owner) can switch it off.
    expect(await refused(toggle(team.kwaku, false, "Try turning off"))).toBe(
      "Only the supervisor can switch this off."
    )
    expect(await refused(toggle(team.esi, false, "Try turning off"))).toBe(
      "Only the supervisor can switch this off."
    )
    expect(await refused(toggle(observer, false, "Try turning off"))).toBe(
      "Only the workspace's owner or the supervisor can change this."
    )

    // Confirmed supervisor switches it off.
    await toggle(
      team.lecturer,
      false,
      "Not required for this cohort.",
      team.id,
      AFTER(1)
    )

    expect((await limits(team.kwaku)).approval).toMatchObject({
      required: false,
      lastChanged: { at: AFTER(1), by: "Dr. K. Mensah-Bonsu" },
      mayChange: true,
    })

    // Workspace log holds both changes with old value, new value and reason.
    const logRows = await database
      .select({
        action: workspaceLog.action,
        actorId: workspaceLog.actorId,
        oldValue: workspaceLog.oldValue,
        newValue: workspaceLog.newValue,
      })
      .from(workspaceLog)
      .where(
        and(
          eq(workspaceLog.workspaceId, team.workspace),
          eq(workspaceLog.action, "review_minutes_changed")
        )
      )
      .orderBy(asc(workspaceLog.createdAt))

    expect(logRows).toEqual([
      {
        action: "review_minutes_changed",
        actorId: team.kwaku,
        oldValue: { requiresReviewMinutes: false },
        newValue: {
          requiresReviewMinutes: true,
          reason: "Keep a written log of each gate review.",
        },
      },
      {
        action: "review_minutes_changed",
        actorId: team.lecturer,
        oldValue: { requiresReviewMinutes: true },
        newValue: {
          requiresReviewMinutes: false,
          reason: "Not required for this cohort.",
        },
      },
    ])
  })

  it("refuses an unconfirmed supervisor, empty reason, closed project, and concurrent second change", async () => {
    expect(await refused(toggle(team.lecturer, true, "  "))).toContain(
      "Say why, so the teams know."
    )

    // Switching to the same value says it was changed already.
    expect(await refused(toggle(team.lecturer, false))).toBe(
      "This was changed already. Reload the page."
    )

    // Two people switching on at once: only the first counts.
    const results = await Promise.all([
      refused(toggle(team.lecturer, true, "First")),
      refused(toggle(team.kwaku, true, "Second")),
    ])

    expect(results.toSorted()).toEqual([
      "This was changed already. Reload the page.",
      "it was not refused",
    ])

    // Unconfirmed supervisor cannot change it.
    const unconfirmedSup = await joinAs(team, "Pending Supervisor", "SUP")

    expect((await limits(unconfirmedSup)).approval.mayChange).toBe(false)
    expect(await refused(toggle(unconfirmedSup, false))).toBe(
      "Only the workspace's owner or the supervisor can change this."
    )

    // Closed project refuses changes and hides Change.
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "Finished." },
    })

    expect((await limits(team.lecturer)).approval.mayChange).toBe(false)
    expect(await refused(toggle(team.lecturer, false))).toBe(
      "This project is closed."
    )
  })

  it("notifies students and confirmed supervisors of every active project in the workspace, in the bell only", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const secondId = await world.start(team.kwaku, team.workspace, {
      title: "Grater",
    })

    const closedId = await world.start(team.kwaku, team.workspace, {
      title: "Old Rig",
    })

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: closedId, reason: "Stopped." },
    })

    const otherWorkspace = await world.addWorkspace(team.yaw, "Other Team")

    const otherId = await world.start(team.yaw, otherWorkspace, {
      title: "Other Project",
    })

    const observer = await joinAs(team, "Observer Person", "Observer")
    const mentor = await joinAs(team, "Mentor Person", "Mentor")

    await world.quiet()

    await toggle(
      team.lecturer,
      true,
      "Every review in this course needs written minutes."
    )

    // No emails sent.
    expect(world.sent()).toEqual([])

    // Actor (lecturer) is not notified about their own action.
    expect(await world.bellOf(team.lecturer)).toEqual([])
    // Observer, mentor, and other workspace's student get nothing.
    expect(await world.bellOf(observer)).toEqual([])
    expect(await world.bellOf(mentor)).toEqual([])
    expect(await world.bellOf(team.yaw)).toEqual([])

    // Kwaku is on both active projects in the workspace, so gets one line for each
    // (none for the closed project).
    const kwakuBell = await world.bellOf(team.kwaku)

    expect(kwakuBell).toHaveLength(2)
    expect(kwakuBell).toEqual(
      expect.arrayContaining([
        {
          kind: "review_minutes_changed",
          title: "Review minutes are now required before a phase is approved",
          text: "Peeler: Every review in this course needs written minutes.",
          path: limitsPath(team.id),
        },
        {
          kind: "review_minutes_changed",
          title: "Review minutes are now required before a phase is approved",
          text: "Grater: Every review in this course needs written minutes.",
          path: limitsPath(secondId),
        },
      ])
    )

    // Other workspace does not follow the setting.
    expect((await limits(team.yaw, otherId)).approval.required).toBe(false)
    expect((await limits(team.kwaku, secondId)).approval.required).toBe(true)

    // Switching off notifies with the switched-off title.
    await world.quiet()
    await toggle(team.lecturer, false, "Course rule lifted.")

    const esiBell = await world.bellOf(team.esi)

    expect(esiBell).toEqual([
      {
        kind: "review_minutes_changed",
        title: "Review minutes are no longer required",
        text: "Peeler: Course rule lifted.",
        path: limitsPath(team.id),
      },
    ])
  })
})

describe("holding phase approval until review minutes are finished", () => {
  it("lets a team sign and submit without minutes, refuses approval until minutes are ready, and keeps what approval was based on", async () => {
    await toggle(team.lecturer, true)

    // Phase 2 has not opened yet: shows no Review minutes box.
    expect((await phase(team.lecturer, "02B")).reviewMinutes).toBeUndefined()

    // Phase 1 is open: shows Review minutes box with Missing.
    expect((await phase(team.lecturer, "02A")).reviewMinutes).toEqual({
      needed: "MIN_TECH_REVIEW",
      neededName: "Technical & Stage-Gate Review",
      isReady: false,
      problems: ["Finish the minutes of this review first."],
    })

    // Team can still sign and submit without minutes.
    await world.submitted(team)
    const submissionId = await world.waitingOf(team, "02A")

    // Direct approval without finished minutes is refused and changes nothing.
    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook: "02A", submissionId },
        })
      )
    ).toBe(
      "This phase cannot be approved: Finish the minutes of this review first."
    )

    expect((await phase(team.lecturer, "02A")).state).toBe("in_review")

    // Finalize a technical review with an open High task.
    const minutesId = await completeDraft(team, {
      form: "MIN_TECH_REVIEW",
      title: "AG-1 Gate Review",
      tasks: [task(team.kwaku, { priority: "High", status: "Open" })],
    })

    await finalize(team, team.kwaku, minutesId)

    expect((await phase(team.lecturer, "02A")).reviewMinutes).toMatchObject({
      found: { id: minutesId, title: "AG-1 Gate Review" },
      isReady: false,
      problems: [
        "ACT-01 of AG-1 Gate Review has high priority and is still open.",
      ],
    })

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook: "02A", submissionId },
        })
      )
    ).toBe(
      "This phase cannot be approved: ACT-01 of AG-1 Gate Review has high priority and is still open."
    )

    // Resolve ACT-01 -> Ready, then reopen ACT-01 just before approval -> refused again!
    await setStatus(team, team.kwaku, minutesId, "ACT-01", "Resolved", "Open")
    expect((await phase(team.lecturer, "02A")).reviewMinutes?.isReady).toBe(
      true
    )

    await setStatus(team, team.kwaku, minutesId, "ACT-01", "Open", "Resolved")
    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook: "02A", submissionId },
        })
      )
    ).toBe(
      "This phase cannot be approved: ACT-01 of AG-1 Gate Review has high priority and is still open."
    )

    // Resolve ACT-01 again -> Approve succeeds and keeps the minutes on the submission.
    await setStatus(team, team.kwaku, minutesId, "ACT-01", "Resolved", "Open")
    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02A", submissionId },
    })

    const [sub] = await database
      .select()
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.id, submissionId))

    expect(sub).toMatchObject({
      decision: "approved",
      reviewMinutesRequired: true,
      reviewMinutesId: minutesId,
    })

    // Switching the setting OFF later changes nothing on the approved phase.
    await toggle(team.lecturer, false, "Turn off later.")

    expect((await phase(team.lecturer, "02A")).reviewMinutes).toMatchObject({
      found: { id: minutesId, title: "AG-1 Gate Review" },
      isReady: true,
      problems: [],
    })
  })

  it("finishes beside the supervisor's own switch-on from another project", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const other = await world.start(team.kwaku, team.workspace, {
      title: "Grater",
    })

    await world.makeReady(other, team.kwaku, team.lecturer)
    await world.submitted(team)
    const submissionId = await world.waitingOf(team, "02A")

    let change: Promise<string | undefined> | undefined

    await database.transaction(async (transaction) => {
      // The approval has the department, and the workspace not yet.
      await holdConfirmedSupervisor(transaction, {
        projectId: team.id,
        personId: team.lecturer,
      })
      change = refused(toggle(team.lecturer, true, "Agreed.", other))
      // Long enough for the switch to reach the department.
      await new Promise((done) => setTimeout(done, 500))
      await approvePhase({
        ctx: { ...ctx(team.lecturer), database: transaction },
        input: { projectId: team.id, workbook: "02A", submissionId },
      })
    })

    expect(await change).toBe("it was not refused")
    expect((await phase(team.lecturer)).state).toBe("approved")
    expect((await limits(team.lecturer)).approval.required).toBe(true)
  })

  it("applies immediately when switched on during review, and does not add the box to an already-approved phase", async () => {
    await world.submitted(team)
    const submissionId = await world.waitingOf(team, "02A")

    // Setting off -> no Review minutes box.
    expect((await phase(team.lecturer, "02A")).reviewMinutes).toBeUndefined()

    // Switch ON just before approval -> stops it!
    await toggle(team.lecturer, true)

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook: "02A", submissionId },
        })
      )
    ).toBe(
      "This phase cannot be approved: Finish the minutes of this review first."
    )

    // Switch OFF -> approves without minutes.
    await toggle(team.lecturer, false)
    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02A", submissionId },
    })

    // Switching ON later leaves the approved phase without a Review minutes box.
    await toggle(team.lecturer, true)
    expect((await phase(team.lecturer, "02A")).reviewMinutes).toBeUndefined()
  })

  it("checks fresh minutes after a change, and lets putting an approved version back work without minutes", async () => {
    // Approve v1 with setting ON and finalized review minutes.
    await toggle(team.lecturer, true)
    await world.submitted(team)
    const sub1 = await world.waitingOf(team, "02A")
    const min1 = await completeDraft(team, { title: "V1 Review" })

    await finalizeMinutes({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        minutesId: min1,
        expectedSavedAt: await world.savedAtOf(team, min1),
      },
      now: NOW,
    })
    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02A", submissionId: sub1 },
      now: AFTER(1),
    })

    const latestRequestId = async () =>
      (
        await database
          .select({ id: phaseChangeRequests.id })
          .from(phaseChangeRequests)
          .where(eq(phaseChangeRequests.projectId, team.id))
          .orderBy(asc(phaseChangeRequests.requestedAt))
      ).at(-1)!.id

    // Request and approve a change.
    await askForChange({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        workbook: "02A",
        reason: "Update spec",
        screens: ["02A-P1.1"],
        affectedIds: "",
      },
      now: AFTER(2),
    })
    const requestId = await latestRequestId()

    await approveChange({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, requestId },
      now: AFTER(3),
    })

    // Putting version 1 back works without new minutes!
    await putVersionBack({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, requestId, reason: "Keep v1." },
      now: AFTER(4),
    })
    expect((await phase(team.lecturer, "02A")).state).toBe("approved")
    expect((await phase(team.lecturer, "02A")).reviewMinutes?.found?.id).toBe(
      min1
    )

    // Request and approve a second change, then submit v2.
    await askForChange({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        workbook: "02A",
        reason: "Second update",
        screens: ["02A-P1.1"],
        affectedIds: "",
      },
      now: AFTER(5),
    })
    const request2 = await latestRequestId()

    await approveChange({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, requestId: request2 },
      now: AFTER(6),
    })

    await world.tickAll(team, team.kwaku, "02A")
    await world.signAll(team, "02A")
    await world.submit(team, team.kwaku, AFTER(6))
    const sub2 = await world.waitingOf(team, "02A")

    // v1's minutes were finalized before the change was approved -> refused!
    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook: "02A", submissionId: sub2 },
          now: AFTER(7),
        })
      )
    ).toBe(
      "This phase cannot be approved: Finish minutes of the review of this change first."
    )

    // Finalize new review minutes AFTER change approval -> approval succeeds!
    const min2 = await completeDraft(team, { title: "V2 Review" })

    await finalizeMinutes({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        minutesId: min2,
        expectedSavedAt: await world.savedAtOf(team, min2),
      },
      now: AFTER(7),
    })
    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02A", submissionId: sub2 },
      now: AFTER(8),
    })

    expect((await phase(team.lecturer, "02A")).reviewMinutes?.found?.id).toBe(
      min2
    )
  })

  it("enforces defense minutes on the last phase", async () => {
    await toggle(team.lecturer, true)

    // Put 02G in review directly in test setup by approving 02A and opening 02G as
    // in_review (simulating the final phase ready for defense).
    await database.insert(projectPhases).values({
      projectId: team.id,
      workbook: "02G",
      state: "open",
      openedAt: NOW,
      version: 1,
    })

    expect((await phase(team.lecturer, "02G")).reviewMinutes).toMatchObject({
      needed: "MIN_SUPERVISOR_DEFENSE",
      neededName: "Lecturer Critique & Defense",
      isReady: false,
      problems: ["Finish the minutes of the defense first."],
    })

    // A technical review on 02G does not satisfy the defense requirement.
    const techId = await world.startMinutes(team, team.kwaku, {
      form: "MIN_TECH_REVIEW",
      title: "02G Tech Review",
      workbook: "02G",
      date: "2027-04-20",
      start: "10:00",
      end: "11:00",
    })

    const techValues = await world.valuesNow(team, team.kwaku, techId)

    await world.write(team, team.kwaku, techId, {
      attendance: tableOf(techValues.values, "attendance").map((row) => ({
        ...row,
        attendance: "Present",
      })),
      items: [
        {
          item: "Check thesis chapters",
          minutes: 15,
          evidence: "All chapters drafted.",
          decision: "Ready for defense.",
          link: '["screen","02A-P1.6"]',
          gateStatus: "Pass",
        },
      ],
    })
    await finalize(team, team.kwaku, techId)
    expect((await phase(team.lecturer, "02G")).reviewMinutes?.isReady).toBe(
      false
    )

    // A defense with Pending sign-off fails.
    const defId = await world.startMinutes(team, team.kwaku, {
      form: "MIN_SUPERVISOR_DEFENSE",
      title: "AG-7 Defense",
      workbook: "02G",
      date: "2027-04-21",
      start: "10:00",
      end: "11:00",
    })

    const defValues = await world.valuesNow(team, team.kwaku, defId)

    await world.write(team, team.kwaku, defId, {
      attendance: tableOf(defValues.values, "attendance").map((row) => ({
        ...row,
        attendance: "Present",
      })),
      questions: [
        {
          chapter: "Ch. 1",
          question: "Explain the scope.",
          response: "Covers the cassava slicer.",
          revision: "No",
        },
      ],
    })
    await finalize(team, team.kwaku, defId)
    expect((await phase(team.lecturer, "02G")).reviewMinutes).toMatchObject({
      found: { id: defId, title: "AG-7 Defense" },
      isReady: false,
      problems: ["DEF-01 still needs a revision or your sign-off."],
    })

    // Supervisor signs off Approved -> Ready!
    await signOff(team, team.lecturer, defId, "Approved", {
      rowId: "DEF-01",
      seen: "Pending",
    })
    expect((await phase(team.lecturer, "02G")).reviewMinutes?.isReady).toBe(
      true
    )
  })
})

describe("which approvals the setting reaches", () => {
  const NEEDS_MINUTES =
    "This phase cannot be approved: Finish the minutes of this review first."

  // One more project of the same people, whose first phase waits for its approval.
  async function another(workspace: string): Promise<Team> {
    const id = await world.start(team.kwaku, workspace, { title: "Grater" })

    await world.join(id, team.kwaku, team.esi, ["DE"])
    await world.join(id, team.kwaku, team.abena, ["AN"])
    await world.makeReady(id, team.kwaku, team.lecturer)

    const other = { ...team, workspace, id }

    await world.submitted(other)

    return other
  }

  it("refuses a second project of the workspace without minutes", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const second = await another(team.workspace)

    await toggle(team.lecturer, true)

    expect(await refused(world.approve(second, team.lecturer))).toBe(
      NEEDS_MINUTES
    )
    expect((await phase(team.lecturer, "02A", second.id)).state).toBe(
      "in_review"
    )
  })

  it("lets a project of another workspace through without minutes", async () => {
    const elsewhere = await another(
      await world.addWorkspace(team.kwaku, "Other class")
    )

    await toggle(team.lecturer, true)
    await world.approve(elsewhere, team.lecturer)

    expect((await phase(team.lecturer, "02A", elsewhere.id)).state).toBe(
      "approved"
    )
  })

  it("waits for a change of the setting in progress in another project, and follows it", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    await world.submitted(team)

    const secondId = await world.start(team.kwaku, team.workspace, {
      title: "Grater",
    })

    let approving: Promise<string> | undefined

    await database.transaction(async (transaction) => {
      await changeReviewMinutesSetting({
        ctx: { ...ctx(team.kwaku), database: transaction },
        input: { projectId: secondId, required: true, reason: "From now on." },
        now: NOW,
      })

      approving = refused(world.approve(team, team.lecturer))

      // Until the approval waits for the workspace's row.
      await vi.waitFor(
        async () => {
          const { rows } = await database.pool.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
          )

          expect(rows).toHaveLength(1)
        },
        { timeout: 10_000 }
      )
    })

    expect(await approving).toBe(NEEDS_MINUTES)
    expect((await phase(team.lecturer, "02A")).state).toBe("in_review")
  })
})

describe("holding a thesis-only pass until review minutes are finished", () => {
  const passWorld = createTestsWorld("02F")

  afterAll(async () => {
    await passWorld.database.pool.end()
  })

  it("refuses openThesisOnly without finished review minutes and approves once ready", async () => {
    const passTeam = await passWorld.begin()

    await passWorld.prepare(results({ "TST-06": "Fail" }))
    await passWorld.signEach()
    await passWorld.askPass()
    const submissionId = await passWorld.waitingOf(passTeam, "02F")

    await changeReviewMinutesSetting({
      ctx: passWorld.ctx(passTeam.lecturer),
      input: {
        projectId: passTeam.id,
        required: true,
        reason: "Defense and gate reviews need minutes.",
      },
    })

    // Refused without finished review minutes.
    expect(await refused(passWorld.pass())).toBe(
      "This phase cannot be approved: Finish the minutes of this review first."
    )

    // Create and finalize a technical review on 02F.
    const studentCtx = passWorld.ctx(passTeam.kwaku)

    const { id: minutesId } = await createMinutes({
      ctx: studentCtx,
      input: {
        projectId: passTeam.id,
        workbook: "02F",
        form: "MIN_TECH_REVIEW",
        title: "AG-6 Prototype Review",
        date: "2027-04-01",
        start: "10:00",
        end: "11:00",
      },
    })

    const draft = await readMinutes({
      ctx: studentCtx,
      input: { projectId: passTeam.id, minutesId },
    })

    const [target] = await linkTargets(
      passWorld.database,
      passTeam.id,
      await phasesOf(passWorld.database, passTeam.id)
    )

    const saved = await saveMinutes({
      ctx: studentCtx,
      input: {
        projectId: passTeam.id,
        minutesId,
        expectedSavedAt: new Date(draft.savedAt),
        values: {
          ...Object.fromEntries(
            Object.entries(draft.values).filter(
              ([key]) => !key.startsWith("last")
            )
          ),
          attendance: tableOf(draft.values, "attendance").map((row) => ({
            ...row,
            attendance: "Present",
          })),
          items: [
            {
              item: "Review prototype tests",
              minutes: 20,
              evidence: "All safety checks passed; throughput below target.",
              decision: "Recommend thesis-only pass.",
              link: target!.link,
              gateStatus: "Action Req",
            },
          ],
        },
      },
    })

    await finalizeMinutes({
      ctx: studentCtx,
      input: {
        projectId: passTeam.id,
        minutesId,
        expectedSavedAt: saved.savedAt,
      },
    })

    // Now openThesisOnly succeeds and keeps the minutes on the submission.
    await passWorld.pass()

    const [sub] = await passWorld.database
      .select()
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.id, submissionId))

    expect(sub).toMatchObject({
      decision: "approved",
      isThesisOnly: true,
      reviewMinutesRequired: true,
      reviewMinutesId: minutesId,
    })
  })
})
