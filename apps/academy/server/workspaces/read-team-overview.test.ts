import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  defenceFeedback,
  personProjectRoles,
  projectPhases,
  supervisorContacts,
  supervisorRequests,
  testPlanReviews,
} from "@/db/schema"
import { dayOf, plus } from "@/lib/project-calendar"
import { openPhase } from "@/server/phases/change-phases"
import { at, createMarkWorld } from "@/server/phases/testing-marks"
import { closeProject } from "@/server/projects/close-project"
import { listMyProjects } from "@/server/projects/list-projects"
import { openProject } from "@/server/projects/with-project"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { readTeamOverview } from "@/server/workspaces/read-team-overview"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })

const world = createMarkWorld()

const { database, ctx } = world

const SECRET_PROBLEM =
  "TOP-SECRET-PROBLEM-STATEMENT-MUST-NOT-LEAK-TO-OVERVIEW"

const SECRET_CHANGE_REASON =
  "TOP-SECRET-CHANGE-REASON-MUST-NOT-LEAK-TO-OVERVIEW"

const SECRET_MARK_ANSWER =
  "TOP-SECRET-MARK-ANSWER-MUST-NOT-LEAK-TO-OVERVIEW"

afterAll(async () => {
  await database.pool.end()
})

async function putOnStudioAi(workspaceId: string, endsOn: string | null = null) {
  await setWorkspacePlan({
    ctx: { database, actor: systemActor },
    input: { workspaceId, plan: "studio_ai", endsOn },
  })
}

async function addMember(workspaceId: string, owner: string, personId: string) {
  await addWorkspaceMember({
    ctx: { database, actor: owner },
    input: { workspaceId, personId },
  })
}

describe("readTeamOverview access and plan gates", () => {
  const base = world.once(async () => {
    const made = await world.setUp()

    await putOnStudioAi(made.workspace)

    const otherStudent = await world.addPerson(
      "Other Student",
      "other.student@university.example",
      "student"
    )

    const stranger = await world.addPerson(
      "Stranger Student",
      "stranger.student@university.example",
      "student"
    )

    await addMember(made.workspace, made.kwaku, otherStudent)

    return { made, otherStudent, stranger }
  })

  let fixture: Awaited<ReturnType<typeof base>>

  beforeEach(async () => {
    fixture = await base()
  })

  it("refuses non-members and non-owners, and checks the plan each time", async () => {
    const { made, otherStudent, stranger } = fixture

    await expect(
      readTeamOverview({
        ctx: ctx(stranger),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    await expect(
      readTeamOverview({
        ctx: ctx(made.lecturer),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    await expect(
      readTeamOverview({
        ctx: ctx(otherStudent),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // Academy Free is refused with the standard limit message.
    await setWorkspacePlan({
      ctx: { database, actor: systemActor },
      input: {
        workspaceId: made.workspace,
        plan: "academy_free",
        endsOn: null,
      },
    })
    await expect(
      readTeamOverview({
        ctx: ctx(made.kwaku),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message: "Academy Free does not include the team overview.",
    })

    // Capstone Pro is refused too.
    await setWorkspacePlan({
      ctx: { database, actor: systemActor },
      input: {
        workspaceId: made.workspace,
        plan: "capstone_pro",
        endsOn: null,
      },
    })
    await expect(
      readTeamOverview({
        ctx: ctx(made.kwaku),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message: "Capstone Pro does not include the team overview.",
    })

    // Studio AI after its last day falls back to Academy Free and is refused.
    await putOnStudioAi(made.workspace, plus(dayOf(new Date()), -1))
    await expect(
      readTeamOverview({
        ctx: ctx(made.kwaku),
        input: { workspaceId: made.workspace },
      })
    ).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message: "Academy Free does not include the team overview.",
    })

    // Buying Studio AI again brings the page back with nothing lost.
    await putOnStudioAi(made.workspace, null)

    const back = await readTeamOverview({
      ctx: ctx(made.kwaku),
      input: { workspaceId: made.workspace },
    })

    expect(back.hasAnyProjects).toBe(true)
    expect(back.rows).toHaveLength(1)
  })
})

describe("readTeamOverview rules on a real database", () => {
  it("covers all seven waiting kinds, unconfirmed-supervisor waits, workspace isolation, privacy, and tile parity", async () => {
    // Starts with kwaku owning team.workspace and team.id having P1 approved.
    const team = await world.begin()

    await putOnStudioAi(team.workspace)

    // Give kwaku's team both an answered changed-data mark on approved P2
    // AND a change request on approved P1 with a secret reason.
    await world.marked()
    await world.answerMark(team, team.kwaku, {
      reason: SECRET_MARK_ANSWER,
      now: at(20),
    })
    await world.ask(team, team.kwaku, {
      reason: SECRET_CHANGE_REASON,
      now: at(21),
    })

    const otherLead = await world.addPerson(
      "Leader Efua",
      "leader.efua@university.example",
      "student"
    )

    const thirdLead = await world.addPerson(
      "Leader Kojo",
      "leader.kojo@university.example",
      "student"
    )

    await addMember(team.workspace, team.kwaku, otherLead)
    await addMember(team.workspace, team.kwaku, thirdLead)

    // Another workspace whose project must never appear in team.workspace's overview.
    const otherWorkspace = await world.addWorkspace(otherLead, "Other Studio")

    const hiddenProject = await world.start(otherLead, otherWorkspace, {
      title: "Hidden Other Workspace Project",
    })

    // 1. Submitted phase with NO confirmed supervisor now; owner has NO role on it.
    const submittedId = await world.start(otherLead, team.workspace, {
      title: "Cassava Grater Submitted",
      problemStatement: SECRET_PROBLEM,
    })

    await world.join(submittedId, otherLead, thirdLead, ["DE", "AN"])
    await world.makeReady(submittedId, otherLead, team.lecturer)

    const submittedTeam = {
      ...team,
      id: submittedId,
      kwaku: otherLead,
      esi: thirdLead,
      abena: thirdLead,
    }

    await world.submitted(submittedTeam, at(15))

    // Remove the confirmed supervisor (e.g. while being replaced): waiting phase stays!
    await database
      .update(supervisorRequests)
      .set({ status: "withdrawn" })
      .where(eq(supervisorRequests.projectId, submittedId))
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, submittedId),
          eq(personProjectRoles.role, "SUP")
        )
      )

    // Owning the workspace does NOT open a project the owner has no role on.
    await expect(
      openProject({
        ctx: ctx(team.kwaku),
        input: { projectId: submittedId },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    // 2. Test plan in open P6 + Thesis feedback answer in open P7.
    const planAndThesisId = await world.start(thirdLead, team.workspace, {
      title: "Maize Dryer Prototype",
    })

    await world.makeReady(planAndThesisId, thirdLead, team.lecturer)
    await database.transaction(async (transaction) => {
      const inside = {
        transaction,
        actor: team.lecturer,
        projectId: planAndThesisId,
      }

      await openPhase(inside, { workbook: "02F", now: at(15) })
      await openPhase(inside, { workbook: "02G", now: at(16) })
    })
    await database.insert(testPlanReviews).values({
      projectId: planAndThesisId,
      workbook: "02F",
      number: 1,
      contentHash: "hash-plan-1",
      askedBy: thirdLead,
      askedAt: at(19),
    })
    await database.insert(defenceFeedback).values({
      projectId: planAndThesisId,
      number: 1,
      loggedBy: team.lecturer,
      loggedAt: at(16),
      saidBy: "supervisor",
      comment: "Clarify energy balance table.",
      chapters: ["02G-CH-04"],
      owners: ["PL"],
      answer: "Added Table 4.2 with measured values.",
      answeredBy: thirdLead,
      answeredAt: at(18),
    })

    // 3. Setting up with a proposed calendar waiting for supervisor.
    const calendarId = await world.start(thirdLead, team.workspace, {
      title: "Pedal Maize Sheller",
    })

    await world.inviteLecturer(calendarId, thirdLead)
    await world.accept(calendarId, team.lecturer)
    await world.propose(calendarId, thirdLead)

    // 4. Unconfirmed supervisor requests for all 3 deciders:
    // department contact, association contact, and IMHOGEN.
    const unlistedSup = {
      name: "Dr. Unlisted Lecturer",
      email: "unlisted.lecturer@university.example",
      title: "Senior Lecturer",
    }

    // Give the association a contact so association requests wait for association contact.
    await database.insert(supervisorContacts).values({
      groupId: team.association,
      name: "Kofi Asante",
      email: (await world.emailOf(team.kofi)).email,
      position: "association_admin",
      howChecked: "Verified with student association",
      addedBy: team.ama,
    })

    const deptWaitId = await world.start(otherLead, team.workspace, {
      title: "Supervisor Dept Wait",
      teamKind: "university_course",
      group: "Mechanical, KNUST",
    })

    await world.inviteLecturer(deptWaitId, otherLead, unlistedSup)

    const assocWaitId = await world.start(otherLead, team.workspace, {
      title: "Supervisor Assoc Wait",
      teamKind: "student_association",
      group: "MechEng Student Assoc.",
    })

    await world.inviteLecturer(assocWaitId, otherLead, unlistedSup)

    const imhogenWaitId = await world.start(otherLead, team.workspace, {
      title: "Supervisor Imhogen Wait",
      teamKind: "independent",
      group: "",
    })

    await world.inviteLecturer(imhogenWaitId, otherLead, unlistedSup)

    // 5. Closed project.
    const closedId = await world.start(otherLead, team.workspace, {
      title: "Closed Roaster",
    })

    await closeProject({
      ctx: ctx(otherLead),
      input: { projectId: closedId, reason: "Scope changed." },
      now: at(22),
    })

    const readNow = at(25)

    const overview = await readTeamOverview({
      ctx: ctx(team.kwaku),
      input: { workspaceId: team.workspace },
      now: readNow,
    })

    // Project of another workspace never shows.
    expect(overview.rows.map(({ id }) => id)).not.toContain(hiddenProject)

    // Closed project does not show in Under way, and shows in Ended.
    expect(overview.rows.map(({ id }) => id)).not.toContain(closedId)

    const ended = await readTeamOverview({
      ctx: ctx(team.kwaku),
      input: { workspaceId: team.workspace, show: "ended" },
      now: readNow,
    })

    expect(ended.rows.map(({ id, state }) => ({ id, state }))).toEqual([
      { id: closedId, state: "closed" },
    ])
    expect(ended.counts).toEqual(overview.counts)

    const byId = new Map(overview.rows.map((row) => [row.id, row]))

    // Submitted phase stays even with no confirmed supervisor now; canOpen is false.
    expect(byId.get(submittedId)).toMatchObject({
      canOpen: false,
      supervisor: undefined,
      waiting: [
        {
          what: "P1 Brief and specifications",
          forWhom: "supervisor",
        },
      ],
    })

    // Owner's project has canOpen: true, changed-data mark, and change request.
    expect(byId.get(team.id)).toMatchObject({
      canOpen: true,
      waiting: [
        { what: "Changed data in P2 Concepts", forWhom: "supervisor" },
        {
          what: "Change to P1 Brief and specifications",
          forWhom: "supervisor",
        },
      ],
    })

    // Test plan + Thesis ordered longest wait first (Thesis at(18) before plan at(19)).
    expect(
      byId.get(planAndThesisId)?.waiting.map((w) => [w.what, w.forWhom])
    ).toEqual([
      ["Thesis", "supervisor"],
      ["Test plan in P6 Prototype and tests", "supervisor"],
    ])

    // Proposed calendar.
    expect(byId.get(calendarId)?.waiting).toMatchObject([
      { what: "Calendar", forWhom: "supervisor" },
    ])

    // Unconfirmed supervisor for all 3 deciders.
    expect(byId.get(deptWaitId)?.waiting).toMatchObject([
      { what: "Supervisor to confirm", forWhom: "department contact" },
    ])
    expect(byId.get(assocWaitId)?.waiting).toMatchObject([
      { what: "Supervisor to confirm", forWhom: "association contact" },
    ])
    expect(byId.get(imhogenWaitId)?.waiting).toMatchObject([
      { what: "Supervisor to confirm", forWhom: "IMHOGEN" },
    ])

    // Privacy: no email, phone, problem statement, reason, answer or comment leaves server.
    const serialized = JSON.stringify(overview)
    const ownerEmail = (await world.emailOf(team.kwaku)).email
    const otherEmail = (await world.emailOf(otherLead)).email
    const lecturerEmail = (await world.emailOf(team.lecturer)).email

    expect(serialized).not.toContain(ownerEmail)
    expect(serialized).not.toContain(otherEmail)
    expect(serialized).not.toContain(lecturerEmail)
    expect(serialized).not.toContain("@")
    expect(serialized).not.toContain(SECRET_PROBLEM)
    expect(serialized).not.toContain(SECRET_CHANGE_REASON)
    expect(serialized).not.toContain(SECRET_MARK_ANSWER)
    expect(serialized).not.toContain("Clarify energy balance")

    // Parity with Your projects: tile phase and state match the row identically.
    const myTiles = await listMyProjects({
      ctx: ctx(team.kwaku),
      input: { workspaceId: team.workspace },
    })

    const tile = myTiles.find(({ id }) => id === team.id)
    const row = byId.get(team.id)

    expect(tile).toBeDefined()
    expect(row?.state).toBe(tile?.state)
    expect(row?.phase).toEqual(tile?.phase)

    const [phaseRow] = await database
      .select()
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02C")
        )
      )

    expect(phaseRow?.state).toBe("open")
    expect(row?.phase).toEqual({ number: 3, state: "open" })
  })

  it("updates a team's row to P2 Open with nothing waiting after P1 is approved", async () => {
    const made = await world.setUp()

    await putOnStudioAi(made.workspace)
    await world.submitted(made, at(1))

    const before = await readTeamOverview({
      ctx: ctx(made.kwaku),
      input: { workspaceId: made.workspace },
      now: at(4),
    })

    expect(before.rows[0]).toMatchObject({
      state: "ready",
      phase: { number: 1, state: "in_review" },
      waiting: [{ what: "P1 Brief and specifications", forWhom: "supervisor" }],
    })

    await world.approve(made, made.lecturer, { now: at(4) })

    const after = await readTeamOverview({
      ctx: ctx(made.kwaku),
      input: { workspaceId: made.workspace },
      now: at(4),
    })

    expect(after.rows[0]).toMatchObject({
      state: "ready",
      phase: { number: 2, state: "open" },
      waiting: [],
    })
  })
})
