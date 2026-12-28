import { addComment } from "@imhogen/engine/comments/comments"
import { and, asc, desc, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  accessLog,
  auditLog,
  notifications,
  personProfiles,
  personProjectRoles,
  phaseSubmissions,
  phaseTestExplanations,
  projectInvitations,
  projectPhases,
  projects,
  supervisorReplacements,
  supervisorRequests,
  toolRecords,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { passingParityAnswers } from "@/lib/parity-index"
import { changeMessages } from "@/lib/phase-changes"
import { routes } from "@/lib/project-routes"
import { isUploadRefusal, refusals } from "@/lib/screen-refusals"
import {
  DESIGN_BRIEF,
  MASTER_SPEC,
  PARITY_INDEX,
  PORTFOLIO_LOCK,
} from "@/lib/tool-id"
import { sampleTestedSpec, sampleTestsOfSheet } from "@/samples/prototype"
import { seededPrototype } from "@/scripts/db/seed-data"
import { changeLimit } from "@/server/limits/change-limit"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { startLinked } from "@/server/linked/start-linked"
import { createLinkedWorld } from "@/server/linked/testing"
import { createMinutes } from "@/server/minutes/create-minutes"
import { askForChange } from "@/server/phases/ask-change"
import { commentRefusal } from "@/server/phases/comment-refusal"
import { approvePhase, openThesisOnly } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { writeRefusal } from "@/server/phases/write-refusal"
import {
  acceptInvitation,
  declineInvitation,
} from "@/server/projects/answer-invitation"
import {
  proposeCalendar,
  saveCalendar,
} from "@/server/projects/change-calendar"
import { changeForm } from "@/server/projects/change-form"
import {
  changeRoles,
  leaveProject,
  nameLeader,
  removePerson,
} from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { createProject } from "@/server/projects/create-project"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { inviteObserver, inviteStudent } from "@/server/projects/invite"
import { NOW } from "@/server/projects/testing"
import {
  askForReplacement,
  askToStop,
} from "@/server/supervisors/ask-for-replacement"
import { followUpWaits } from "@/server/supervisors/follow-up-waits"
import { replaceSupervisor } from "@/server/supervisors/replace-supervisor"
import { logFeedback } from "@/server/thesis/feedback"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { handOverChapter } from "@/server/thesis/review-chapter"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { refused, type Team } from "./testing"
import { at, createMarkWorld } from "./testing-marks"
import {
  approveChapters,
  passingLockAnswers,
  submitThesis,
  tickReleases,
} from "./testing-thesis"

vi.setConfig({ testTimeout: 60_000 })

const FINAL_MSG = refusals.finalApproval

const CLOSED_MSG = refusals.projectClosed

const FEE_MSG = changeMessages.closingFeeOwed

const DAY_MS = 24 * 60 * 60 * 1000

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

const world = createMarkWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

async function putPhase(
  projectId: string,
  workbook: Workbook,
  state: "open" | "in_review" | "approved" | "skipped"
) {
  await database
    .insert(projectPhases)
    .values({
      projectId,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: state === "approved" ? NOW : null,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: state === "approved" ? NOW : null },
    })
}

async function prepareLastPhaseInReview({
  projectId = team.id,
  track = "AC-PD",
  by = team.kwaku,
  skipped = [],
  isFeeSettled = true,
  submittedAt = NOW,
}: {
  projectId?: string
  track?: ServiceTrack
  by?: string
  skipped?: readonly Workbook[]
  isFeeSettled?: boolean
  submittedAt?: Date
} = {}): Promise<{ workbook: Workbook; submissionId: string }> {
  const { phases } = routes[track]
  const last = phases.at(-1)!.workbook

  for (const { workbook } of phases.slice(0, -1)) {
    await putPhase(
      projectId,
      workbook,
      skipped.includes(workbook) ? "skipped" : "approved"
    )
  }

  await putPhase(projectId, last, "in_review")

  if (isFeeSettled) {
    await database.transaction((transaction) =>
      unlockCleanCopy(transaction, projectId)
    )
  }

  const [submission] = await database
    .insert(phaseSubmissions)
    .values({
      projectId,
      workbook: last,
      submittedBy: by,
      submittedAt,
      checkResults: [],
      limitValues: {},
    })
    .returning()

  await submitThesis(database, {
    projectId,
    track,
    workbook: last,
    by,
    at: NOW,
  })

  return { workbook: last, submissionId: submission!.id }
}

async function statusOf(projectId = team.id) {
  const [row] = await database
    .select({ status: projects.status })
    .from(projects)
    .where(eq(projects.id, projectId))

  return row!.status
}

describe("which approvals finish a project", () => {
  it("product design 02G finishes the project, audits it, and records date and supervisor", async () => {
    const { workbook, submissionId } = await prepareLastPhaseInReview()
    const decidedAt = new Date("2027-04-24T10:00:00Z")

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
      now: decidedAt,
    })

    expect(await statusOf()).toBe("completed")

    const [statusLine] = await database
      .select({
        action: auditLog.action,
        actorId: auditLog.actorId,
        field: auditLog.field,
        oldValue: auditLog.oldValue,
        newValue: auditLog.newValue,
        reason: auditLog.reason,
      })
      .from(auditLog)
      .where(and(eq(auditLog.projectId, team.id), eq(auditLog.field, "status")))
      .orderBy(desc(auditLog.createdAt))
      .limit(1)

    expect(statusLine).toMatchObject({
      action: "transitioned",
      actorId: team.lecturer,
      oldValue: "active",
      newValue: "completed",
      reason: "Final approval",
    })

    const [project] = await database
      .select()
      .from(projects)
      .where(eq(projects.id, team.id))

    const approval = await finalApprovalOf(database, project!)

    expect(approval).toMatchObject({ at: decidedAt })
    expect(approval?.by).toBeTruthy()
  })

  it("product design 02F does not finish the project, also with a thesis-only pass", async () => {
    for (const workbook of ["02B", "02C", "02D", "02E"] as const) {
      await putPhase(team.id, workbook, "approved")
    }

    await putPhase(team.id, "02F", "open")
    await world.putPartsList(team)

    // Its first phase is approved, without the two rows the prototype is tested against.
    const specs = await database
      .update(toolRecords)
      .set({ payload: sampleTestedSpec })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, MASTER_SPEC)
        )
      )
      .returning({ id: toolRecords.id })

    expect(specs).toHaveLength(1)
    await world.fillPrototype(team)
    await world.tickAll(team, team.kwaku, "02F")

    await database
      .insert(personProjectRoles)
      .values([
        { projectId: team.id, personId: team.abena, role: "CA" },
        { projectId: team.id, personId: team.abena, role: "TE" },
      ])
      .onConflictDoNothing()

    const viewPass = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02F" },
      now: at(4),
    })

    for (const [person, role] of [
      [team.kwaku, "PL"],
      [team.abena, "CA"],
      [team.abena, "TE"],
    ] as const) {
      await signPhase({
        ctx: ctx(person),
        input: {
          projectId: team.id,
          workbook: "02F",
          role,
          version: viewPass.version,
          comment: "",
        },
        now: at(4),
      })
    }

    await submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02F" },
      now: at(4),
    })

    const [submission] = await database
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, team.id),
          eq(phaseSubmissions.workbook, "02F")
        )
      )

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        workbook: "02F",
        submissionId: submission!.id,
      },
      now: at(5),
    })
    expect(await statusOf()).toBe("active")

    // Thesis-only pass on 02F with a failed test also leaves the project active.
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const second = await world.start(team.kwaku, team.workspace, {
      title: "Second Peeler",
    })

    const secondTeam = { ...team, id: second }

    await world.join(second, team.kwaku, team.esi, ["DE"])
    await world.join(second, team.kwaku, team.abena, ["AN", "CA", "TE"])
    await world.makeReady(second, team.kwaku, team.lecturer)

    for (const workbook of ["02A", "02B", "02C", "02D", "02E"] as const) {
      await putPhase(second, workbook, "approved")
    }

    await putPhase(second, "02F", "open")
    await world.putPartsList(secondTeam)
    await world.putSpecifications(secondTeam)
    await world.fillPrototype(secondTeam, { tests: sampleTestsOfSheet })
    await world.tickAll(secondTeam, team.kwaku, "02F")
    await database.insert(phaseTestExplanations).values({
      projectId: second,
      workbook: "02F",
      testId: seededPrototype.explained.testId,
      why: seededPrototype.explained.why,
      next: seededPrototype.explained.next,
      changedBy: team.kwaku,
      changedAt: NOW,
    })

    const afterTarget = new Date("2027-06-01T10:00:00Z")

    const view02f = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: second, workbook: "02F" },
      now: afterTarget,
    })

    for (const [person, role] of [
      [team.kwaku, "PL"],
      [team.abena, "CA"],
      [team.abena, "TE"],
    ] as const) {
      await signPhase({
        ctx: ctx(person),
        input: {
          projectId: second,
          workbook: "02F",
          role,
          version: view02f.version,
          comment: "",
        },
        now: afterTarget,
      })
    }

    await submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: second, workbook: "02F", asksThesisOnly: true },
      now: afterTarget,
    })

    const [sub2] = await database
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, second),
          eq(phaseSubmissions.workbook, "02F")
        )
      )

    await openThesisOnly({
      ctx: ctx(team.lecturer),
      input: {
        projectId: second,
        workbook: "02F",
        submissionId: sub2!.id,
        usedUp: [],
        reason: "Safety passed, write up the shortfall.",
      },
      now: afterTarget,
    })
    expect(await statusOf(second)).toBe("active")
  })

  it.each([
    [
      "Improving a process (03H)",
      "AC-PR-A",
      { output: "existing_process", researchFirst: "no" },
      [],
    ],
    [
      "New process line (03H)",
      "AC-PR-B",
      { output: "new_line", researchFirst: "no" },
      [],
    ],
    [
      "Research with P6 and P7 skipped (04H)",
      "AC-RD",
      { output: "research", researchFirst: "" },
      ["04F", "04G"] as const,
    ],
  ] as const)(
    "%s finishes the project",
    async (_label, track, form, skipped) => {
      await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

      const projectId = await world.start(team.kwaku, team.workspace, {
        title: `Route ${track}`,
        ...form,
      })

      await world.join(projectId, team.kwaku, team.esi, ["DE"])
      await world.join(projectId, team.kwaku, team.abena, ["AN"])
      await world.makeReady(projectId, team.kwaku, team.lecturer)

      if (skipped.length > 0) {
        await putPhase(projectId, "04E", "approved")
        await database.insert(phaseSubmissions).values({
          projectId,
          workbook: "04E",
          submittedBy: team.kwaku,
          submittedAt: NOW,
          decision: "approved",
          decidedBy: team.lecturer,
          decidedAt: NOW,
          result: "not_feasible",
          resultFound: {
            found: "Not Currently Feasible",
            screen: { toolId: "04E-P5.4", name: "Feasibility" },
          },
          isThesisOnly: true,
          thesisOnlyReason: "Not feasible, proceed directly to thesis.",
          checkResults: [],
          limitValues: {},
        })
      }

      const { workbook, submissionId } = await prepareLastPhaseInReview({
        projectId,
        track,
        skipped,
      })

      await approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId, workbook, submissionId },
        now: at(10),
      })

      expect(await statusOf(projectId)).toBe("completed")
    }
  )

  it("an earlier phase approved again after a change does not finish the project", async () => {
    await world.ask(team, team.kwaku, { workbook: "02A", now: at(2) })
    await world.reopen(team, team.lecturer, at(3))
    await world.tickAll(team, team.kwaku, "02A")
    await world.signAll(team, "02A")
    await world.submit(team, team.kwaku, at(4), "02A")
    await world.approve(team, team.lecturer, { workbook: "02A", now: at(5) })

    expect(await statusOf()).toBe("active")
  })
})

describe("the closing fee check", () => {
  it("holds nothing while the switch is off on Academy Free", async () => {
    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    const { workbook, submissionId } = await prepareLastPhaseInReview({
      isFeeSettled: false,
    })

    const view = await readPhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook },
      checkClosingFee: false,
    })

    expect(view.held).toEqual([])

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
      checkClosingFee: false,
    })
    expect(await statusOf()).toBe("completed")
  })

  it("with switch on, holds Academy Free final approval, still allows submitting, and unlocks once clean copy is unlocked", async () => {
    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    for (const workbook of ["02B", "02C", "02D", "02E", "02F"] as const) {
      await putPhase(team.id, workbook, "approved")
    }

    await putPhase(team.id, "02G", "open")
    await database
      .insert(personProjectRoles)
      .values({ personId: team.abena, projectId: team.id, role: "CA" })

    // The first phase has specifications, which the team explains.
    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: PARITY_INDEX,
        values: passingParityAnswers(
          await approvedWorkForLastPhase(database, { id: team.id })
        ),
      },
    })

    await saveScreen({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        toolId: PORTFOLIO_LOCK,
        values: await passingLockAnswers(database, {
          projectId: team.id,
          by: team.kwaku,
        }),
      },
    })
    await tickReleases(database, {
      projectId: team.id,
      workbook: "02G",
      by: team.kwaku,
      at: NOW,
    })

    // Team writes all 10 chapters, approves them, signs and submits even with switch on.
    for (const id of [
      "CH-01",
      "CH-02",
      "CH-03",
      "CH-04",
      "CH-05",
      "CH-06",
      "CH-07",
      "CH-08",
      "CH-09",
      "CH-10",
    ]) {
      const section: Record<string, string> =
        id === "CH-03"
          ? {
              heading: "Summary",
              text: "It works.",
              approved: "02A-P1.6:specifications",
            }
          : { heading: "Summary", text: "It works." }

      await saveScreen({
        ctx: ctx(team.kwaku),
        input: {
          projectId: team.id,
          toolId: `02G-${id}`,
          values: { sections: [section] },
        },
      })
    }

    await approveChapters(database, {
      projectId: team.id,
      track: "AC-PD",
      by: team.lecturer,
      at: NOW,
    })

    const openView = await readPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
      checkClosingFee: true,
    })

    expect(openView.held).toEqual([])

    for (const [person, role] of [
      [team.kwaku, "PL"],
      [team.esi, "DE"],
      [team.abena, "CA"],
    ] as const) {
      await signPhase({
        ctx: ctx(person),
        input: {
          projectId: team.id,
          workbook: "02G",
          role,
          version: openView.version,
          comment: "",
        },
      })
    }

    await submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: "02G" },
    })

    const reviewView = await readPhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02G" },
      checkClosingFee: true,
    })

    expect(reviewView.held).toEqual([FEE_MSG])

    const [submission] = await database
      .select()
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, team.id),
          eq(phaseSubmissions.workbook, "02G")
        )
      )

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: {
            projectId: team.id,
            workbook: "02G",
            submissionId: submission!.id,
          },
          checkClosingFee: true,
        })
      )
    ).toBe(FEE_MSG)

    // Nothing was saved when refused.
    expect(await statusOf()).toBe("active")

    const [phaseAfterRefusal] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02G")
        )
      )

    expect(phaseAfterRefusal?.state).toBe("in_review")

    // Unlocking the clean copy settles it and final approval goes through.
    await database.transaction((transaction) =>
      unlockCleanCopy(transaction, team.id)
    )

    const afterUnlock = await readPhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook: "02G" },
      checkClosingFee: true,
    })

    expect(afterUnlock.held).toEqual([])

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        workbook: "02G",
        submissionId: submission!.id,
      },
      checkClosingFee: true,
    })

    expect(await statusOf()).toBe("completed")
  })

  it.each([
    ["Capstone Pro", { plan: "capstone_pro" }, true],
    ["Studio AI", { plan: "studio_ai", planEndsOn: inDays(10) }, true],
    [
      "Capstone Pro on its last day",
      { plan: "capstone_pro", planEndsOn: inDays(0) },
      true,
    ],
    [
      "Academy Free with own limit no closing fee",
      { plan: "academy_free", ownLimits: { paysClosingFee: false } },
      true,
    ],
    [
      "Capstone Pro that ended yesterday",
      { plan: "capstone_pro", planEndsOn: inDays(-1) },
      false,
    ],
  ] as const)(
    "with switch on, %s -> allowed=%s",
    async (_label, workspace, allowed) => {
      await world.setWorkspace(team.workspace, workspace)

      const { workbook, submissionId } = await prepareLastPhaseInReview({
        isFeeSettled: false,
        submittedAt: new Date(),
      })

      const run = approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, workbook, submissionId },
        checkClosingFee: true,
      })

      if (allowed) {
        await run
        expect(await statusOf()).toBe("completed")
      } else {
        expect(await refused(run)).toBe(FEE_MSG)
        expect(await statusOf()).toBe("active")
      }
    }
  )
})

describe("notifications, waiting cleanup, concurrency, permissions and rollback", () => {
  it("tells students, leader by email, observers and mentors, and the supervisor only of the portfolio", async () => {
    const observer = await world.addPerson("Ama Obs", "obs@x.example")
    const mentor = await world.addPerson("Kofi Men", "mentor@x.example")

    await database.insert(personProjectRoles).values([
      { personId: observer, projectId: team.id, role: "Observer" },
      { personId: mentor, projectId: team.id, role: "Mentor" },
    ])

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    await world.quiet()
    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
      now: at(10),
    })

    const bells = await database
      .select({
        personId: notifications.personId,
        kind: notifications.kind,
        title: notifications.title,
      })
      .from(notifications)
      .where(eq(notifications.projectId, team.id))
      .orderBy(asc(notifications.kind))

    const forPerson = (id: string) =>
      bells.filter(({ personId }) => personId === id)

    const portfolioLine = (personId: string) => ({
      personId,
      kind: "portfolio_ready",
      title: "Choose whether your name is on the portfolio page of Peeler",
    })

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(forPerson(student)).toEqual([
        portfolioLine(student),
        {
          personId: student,
          kind: "phase_approved",
          title: "P7 is approved. The project is finished",
        },
      ])
    }

    for (const watcher of [observer, mentor]) {
      expect(forPerson(watcher)).toEqual([
        {
          personId: watcher,
          kind: "project_completed",
          title: "Peeler is finished",
        },
      ])
    }

    expect(forPerson(team.lecturer)).toEqual([portfolioLine(team.lecturer)])

    const sent = world.transport().sent

    expect(sent).toHaveLength(1)
    expect(sent[0]?.text).toContain("The project is finished.")
  })

  it("withdraws open invitations, ends an open replacement, and hourly jobs send nothing afterwards", async () => {
    const invitee = await world.addPerson("Akua Invited", "akua@x.example")

    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        name: "Akua Invited",
        email: "akua@x.example",
        kind: "observer",
      },
      now: at(1),
    })

    const [invitation] = await database
      .select()
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, team.id),
          eq(projectInvitations.email, "akua@x.example")
        )
      )

    await askToStop({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, details: "Leaving on sabbatical." },
      now: at(2),
    })

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
      now: at(10),
    })

    const [invAfter] = await database
      .select({ status: projectInvitations.status })
      .from(projectInvitations)
      .where(eq(projectInvitations.id, invitation!.id))

    expect(invAfter?.status).toBe("withdrawn")

    const unreadInvite = await database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.projectId, team.id),
          eq(notifications.personId, invitee),
          eq(notifications.kind, "project_invited"),
          isNull(notifications.readAt)
        )
      )

    expect(unreadInvite).toEqual([])

    const access = await database
      .select({ action: accessLog.action, email: accessLog.email })
      .from(accessLog)
      .where(eq(accessLog.projectId, team.id))

    expect(access).toContainEqual({
      action: "invite_withdrawn",
      email: "akua@x.example",
    })

    const [replacement] = await database
      .select({
        status: supervisorReplacements.status,
        ending: supervisorReplacements.ending,
      })
      .from(supervisorReplacements)
      .where(eq(supervisorReplacements.projectId, team.id))
      .orderBy(desc(supervisorReplacements.waitingSince))

    expect(replacement).toEqual({
      status: "ended",
      ending: "project_finished",
    })

    // Answering the withdrawn invitation fails.
    expect(
      await refused(
        acceptInvitation({
          ctx: ctx(invitee),
          input: { invitationId: invitation!.id },
        })
      )
    ).toBeTruthy()

    // Hourly job runs 30 working days later and sends nothing.
    const sentBefore = world.sent().length

    const summary = await followUpWaits({
      ctx: { database, transport: ctx(team.kwaku).transport },
      now: new Date("2027-06-14T10:00:00Z"),
    })

    expect(summary).toEqual({
      supervisorsReminded: 0,
      teamsTold: 0,
      contactsReminded: 0,
      sentToImhogen: 0,
      chosenReminded: 0,
      unanswered: 0,
      failed: [],
    })
    expect(world.sent()).toHaveLength(sentBefore)
  })

  it("rolls back the whole approval if a step fails inside the transaction", async () => {
    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        name: "Yaa Rollback",
        email: "rollback@x.example",
        kind: "observer",
      },
      now: at(1),
    })

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    await world.quiet()

    await database.pool.query(`
      CREATE OR REPLACE FUNCTION fail_complete_test() RETURNS trigger AS $$
      BEGIN
        IF NEW.status = 'completed' THEN
          RAISE EXCEPTION 'simulated failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER fail_complete_test_trg
        BEFORE UPDATE ON projects
        FOR EACH ROW EXECUTE FUNCTION fail_complete_test();
    `)

    try {
      await expect(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook, submissionId },
          now: at(10),
        })
      ).rejects.toThrow()
    } finally {
      await database.pool.query(`
        DROP TRIGGER IF EXISTS fail_complete_test_trg ON projects;
        DROP FUNCTION IF EXISTS fail_complete_test();
      `)
    }

    expect(await statusOf()).toBe("active")

    const [phase] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02G")
        )
      )

    expect(phase?.state).toBe("in_review")

    const [sub] = await database
      .select({ decision: phaseSubmissions.decision })
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.id, submissionId))

    expect(sub?.decision).toBeNull()

    const [inv] = await database
      .select({ status: projectInvitations.status })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, team.id),
          eq(projectInvitations.email, "rollback@x.example")
        )
      )

    expect(inv?.status).toBe("pending")
    expect(world.sent()).toHaveLength(0)
  })

  it("saves one of two simultaneous final approvals and refuses the other", async () => {
    const { workbook, submissionId } = await prepareLastPhaseInReview()

    const results = await Promise.allSettled([
      approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, workbook, submissionId },
        now: at(10),
      }),
      approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, workbook, submissionId },
        now: at(10),
      }),
    ])

    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(
      1
    )
    expect(results.filter(({ status }) => status === "rejected")).toHaveLength(
      1
    )
    expect(await statusOf()).toBe("completed")
  })

  it("refuses final approval from a student, observer, unconfirmed supervisor, or student-supervisor", async () => {
    const observer = await world.addPerson("Obs", "obs2@x.example")
    const outsider = await world.addPerson("Out", "out@x.example")

    await database
      .insert(personProjectRoles)
      .values({ personId: observer, projectId: team.id, role: "Observer" })

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    for (const actor of [team.kwaku, observer, outsider]) {
      expect(
        await refused(
          approvePhase({
            ctx: ctx(actor),
            input: { projectId: team.id, workbook, submissionId },
          })
        )
      ).toBeTruthy()
    }

    // Student on the team who also holds SUP cannot give final approval.
    await database
      .insert(personProjectRoles)
      .values({ personId: team.lecturer, projectId: team.id, role: "TE" })

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook, submissionId },
        })
      )
    ).toBeTruthy()

    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.personId, team.lecturer),
          eq(personProjectRoles.role, "TE")
        )
      )

    // Unconfirmed supervisor cannot give final approval.
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not confirmed" })
      .where(eq(supervisorRequests.projectId, team.id))

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook, submissionId },
        })
      )
    ).toBeTruthy()

    // Student persona cannot give final approval either.
    await database
      .update(supervisorRequests)
      .set({ status: "confirmed", reason: null })
      .where(eq(supervisorRequests.projectId, team.id))
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))

    expect(
      await refused(
        approvePhase({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, workbook, submissionId },
        })
      )
    ).toBeTruthy()

    expect(await statusOf()).toBe("active")
  })

  it("frees the workspace slot on Academy Free so the leader can create a new project", async () => {
    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    const newForm = {
      title: "Next Machine",
      problemStatement:
        "Small processors need a cleaner mill with an enclosed hopper and easy washdown.",
      academicLevel: "final_year_capstone" as const,
      defenceDate: "2027-06-01",
      durationWeeks: "16",
      output: "machine" as const,
      researchFirst: "no" as const,
      teamKind: "independent" as const,
      group: "",
    }

    // Blocked while the active project takes the single Academy Free slot.
    expect(
      await refused(
        createProject({
          ctx: ctx(team.kwaku),
          input: { workspaceId: team.workspace, form: newForm },
          now: NOW,
        })
      )
    ).toContain("1 active project")

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
    })

    // Free now!
    const created = await createProject({
      ctx: ctx(team.kwaku),
      input: { workspaceId: team.workspace, form: newForm },
      now: NOW,
    })

    expect(created.projectId).toBeTruthy()
  })
})

describe("refused actions after final approval vs closed early", () => {
  it("refuses a save that comes during the approval in words, and never by a deadlock", async () => {
    const { workbook, submissionId } = await prepareLastPhaseInReview()

    const waiting = async (count: number) =>
      vi.waitFor(
        async () => {
          const { rows } = await database.pool.query<{ waiting: number }>(
            `SELECT count(*)::int AS waiting FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`
          )

          expect(rows[0]!.waiting).toBe(count)
        },
        { timeout: 10_000, interval: 20 }
      )

    // Holds the phase, so that the approval is under way when the save comes.
    const [approved, saved] = await database.transaction(
      async (transaction) => {
        await transaction
          .select()
          .from(projectPhases)
          .where(
            and(
              eq(projectPhases.projectId, team.id),
              eq(projectPhases.workbook, workbook)
            )
          )
          .for("update")

        const approval = refused(
          approvePhase({
            ctx: ctx(team.lecturer),
            input: { projectId: team.id, workbook, submissionId },
          })
        )

        await waiting(1)

        const save = refused(
          saveScreen({
            ctx: ctx(team.kwaku),
            input: { projectId: team.id, toolId: "02G-CH-01", values: {} },
          })
        )

        await waiting(2)

        // Not awaited here: both go on once this transaction ends.
        return [() => approval, () => save] as const
      }
    )

    expect(await approved()).toBe("it was not refused")
    expect(await saved()).toBe(FINAL_MSG)
    expect(await statusOf()).toBe("completed")
  })

  it("tells the invited person of the final approval on a page from before it, and nobody else", async () => {
    const invitee = await world.addPerson("Akua Late", "late@x.example")
    const stranger = await world.addPerson("Yaw Else", "else@x.example")

    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        name: "Akua Late",
        email: "late@x.example",
        kind: "observer",
      },
      now: at(1),
    })

    const { id: invitationId } = await world.invitationOf(
      team.id,
      "late@x.example"
    )

    const { workbook, submissionId } = await prepareLastPhaseInReview()

    await approvePhase({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, workbook, submissionId },
    })

    const input = { invitationId }

    expect(await refused(acceptInvitation({ ctx: ctx(invitee), input }))).toBe(
      FINAL_MSG
    )
    expect(await refused(declineInvitation({ ctx: ctx(invitee), input }))).toBe(
      FINAL_MSG
    )
    expect(await refused(acceptInvitation({ ctx: ctx(stranger), input }))).toBe(
      "This invitation is no longer open."
    )
  })

  async function assertAllRefused(
    mode: "completed" | "closed",
    expectedMessage: string
  ) {
    const invitee = await world.addPerson("Pending", `pend-${mode}@x.example`)

    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        name: "Pending",
        email: `pend-${mode}@x.example`,
        kind: "observer",
      },
      now: at(1),
    })

    const [invitation] = await database
      .select()
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, team.id),
          eq(projectInvitations.email, `pend-${mode}@x.example`)
        )
      )

    if (mode === "completed") {
      const { workbook, submissionId } = await prepareLastPhaseInReview()

      await approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, workbook, submissionId },
        now: at(10),
      })
    } else {
      await closeProject({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, reason: "Stopped early." },
        now: at(10),
      })
    }

    // Re-open the invitation row directly to test answer-invitation's own project status check.
    await database
      .update(projectInvitations)
      .set({ status: "pending", answeredBy: null, answeredAt: null })
      .where(eq(projectInvitations.id, invitation!.id))

    const [briefRecord] = await database
      .select({ id: toolRecords.id })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, DESIGN_BRIEF)
        )
      )

    expect(isUploadRefusal(expectedMessage)).toBe(true)
    expect(
      await writeRefusal(database, team.kwaku, {
        projectId: team.id,
        toolId: DESIGN_BRIEF,
      })
    ).toBe(expectedMessage)
    expect(
      await refused(
        saveScreen({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            toolId: DESIGN_BRIEF,
            values: {},
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await commentRefusal(database, team.kwaku, {
        projectId: team.id,
        toolId: DESIGN_BRIEF,
      })
    ).toBe(expectedMessage)
    expect(
      await refused(
        addComment({
          ctx: ctx(team.kwaku),
          input: { recordId: briefRecord!.id, body: "Still commenting?" },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        askForChange({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            workbook: "02A",
            reason: "Change it",
            screens: [DESIGN_BRIEF],
            affectedIds: "",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        changeLimit({
          ctx: ctx(team.lecturer),
          input: {
            projectId: team.id,
            limit: "budget_cap_ghs",
            value: "5000",
            reason: "More budget",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        changeReviewMinutesSetting({
          ctx: ctx(team.lecturer),
          input: {
            projectId: team.id,
            required: true,
            reason: "Require minutes",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        saveCalendar({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            form: { startDate: "2026-09-14", dates: {} },
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        proposeCalendar({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            form: { startDate: "2026-09-14", dates: {} },
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        changeForm({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            revision: 1,
            form: {
              title: "Renamed",
              problemStatement:
                "Small processors need a cleaner mill with an enclosed hopper and easy washdown.",
              academicLevel: "final_year_capstone",
              defenceDate: "2027-06-01",
              durationWeeks: "16",
              output: "machine",
              researchFirst: "no",
              teamKind: "independent",
              group: "",
            },
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        changeRoles({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            personId: team.esi,
            roles: ["DE", "CA"],
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        leaveProject({ ctx: ctx(team.esi), input: { projectId: team.id } })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        removePerson({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, personId: team.esi },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        inviteStudent({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            name: "New Student",
            email: "new.student@x.example",
            roles: ["TE"],
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        inviteObserver({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            name: "New Obs",
            email: "new.obs@x.example",
            kind: "observer",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        nameLeader({
          ctx: ctx(team.lecturer),
          input: {
            projectId: team.id,
            leaderId: team.esi,
            leaves: "no",
            roles: ["DE"],
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        acceptInvitation({
          ctx: ctx(invitee),
          input: { invitationId: invitation!.id },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        declineInvitation({
          ctx: ctx(invitee),
          input: { invitationId: invitation!.id },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        askForReplacement({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            reason: "has_left",
            details: "Left",
            name: "",
            email: "",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        replaceSupervisor({
          ctx: ctx(team.akua),
          input: {
            projectId: team.id,
            seen: { requestId: "00000000-0000-4000-8000-000000000001" },
            form: {
              reason: "has_left",
              details: "Left",
              person: "other",
              name: "Dr. New",
              email: "new.sup@university.example",
              phone: "+233 50 111 2222",
              title: "Lecturer",
              isOnStaff: false,
            },
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        closeProject({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, reason: "Close it" },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        createMinutes({
          ctx: ctx(team.kwaku),
          input: {
            projectId: team.id,
            workbook: "02G",
            form: "MIN_TEAM_SYNC",
          },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        handOverChapter({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, toolId: "02G-CH-01" },
        })
      )
    ).toBe(expectedMessage)
    expect(
      await refused(
        logFeedback({
          ctx: ctx(team.lecturer),
          input: {
            projectId: team.id,
            comment: "Late comment",
            saidBy: "supervisor",
            chapters: ["02G-CH-01"],
            owners: ["PL"],
            targetDate: "",
          },
        })
      )
    ).toBe(expectedMessage)
  }

  it("says the final-approval refusal on every action for a completed project", async () => {
    await assertAllRefused("completed", FINAL_MSG)
  })

  it("still says the closed refusal on every action for a closed project", async () => {
    await assertAllRefused("closed", CLOSED_MSG)
  })
})

describe("linked projects from a finished vs closed project", () => {
  const linked = createLinkedWorld()

  afterAll(async () => {
    await linked.database.pool.end()
  })

  it("starts a linked project from a finished project and refuses a closed one", async () => {
    const line = await linked.approvedLine()

    // Finish the process line (03H).
    for (const workbook of ["03E", "03F", "03G"] as const) {
      await linked.database
        .insert(projectPhases)
        .values({
          projectId: line.id,
          workbook,
          state: "approved",
          openedAt: NOW,
          approvedAt: NOW,
        })
        .onConflictDoUpdate({
          target: [projectPhases.projectId, projectPhases.workbook],
          set: { state: "approved", approvedAt: NOW },
        })
    }

    await linked.database
      .insert(projectPhases)
      .values({
        projectId: line.id,
        workbook: "03H",
        state: "in_review",
        openedAt: NOW,
      })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: { state: "in_review" },
      })

    const [sub] = await linked.database
      .insert(phaseSubmissions)
      .values({
        projectId: line.id,
        workbook: "03H",
        submittedBy: line.kwaku,
        submittedAt: NOW,
        checkResults: [],
        limitValues: {},
      })
      .returning()

    await submitThesis(linked.database, {
      projectId: line.id,
      track: "AC-PR-B",
      workbook: "03H",
      by: line.kwaku,
      at: NOW,
    })

    await linked.database.transaction((transaction) =>
      unlockCleanCopy(transaction, line.id)
    )
    await approvePhase({
      ctx: linked.ctx(line.lecturer),
      input: { projectId: line.id, workbook: "03H", submissionId: sub!.id },
      now: at(10),
    })

    // Starting a linked project from a completed project succeeds.
    const started = await linked.startOne(line, "EQ-02")

    expect(started).toBeTruthy()

    // Closing another line early refuses starting a linked project with "This project is closed.".
    const closedLine = await linked.approvedLine()

    await closeProject({
      ctx: linked.ctx(closedLine.kwaku),
      input: { projectId: closedLine.id, reason: "Stopped early." },
      now: at(10),
    })

    expect(
      await refused(
        startLinked({
          ctx: linked.ctx(closedLine.kwaku),
          input: {
            projectId: closedLine.id,
            resultId: "EQ-02",
            students: [closedLine.kwaku],
            form: {
              title: "Blocked Machine",
              problemStatement:
                "Small processors need a cleaner mill with an enclosed hopper and easy washdown.",
              academicLevel: "final_year_capstone",
              defenceDate: "2027-06-01",
              durationWeeks: "16",
              output: "machine",
              researchFirst: "no",
              teamKind: "independent",
              group: "",
            },
          },
          now: NOW,
        })
      )
    ).toBe(CLOSED_MSG)
  })
})
