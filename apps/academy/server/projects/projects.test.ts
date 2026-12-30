import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { projectDetails, projects, serviceTracks } from "@/db/schema"
import type { ProjectForm } from "@/lib/project-fields"
import { projectStateNames } from "@/lib/project-state"
import { backPathOf } from "@/lib/start-path"
import { decideRequest } from "@/server/supervisors/decide-request"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

import { calendarsOf, datesOf } from "./calendar-rows"
import { saveCalendar } from "./change-calendar"
import { changeForm } from "./change-form"
import { changeRoles, leaveProject } from "./change-people"
import { closeProject } from "./close-project"
import { createProject, whyNoNewProject } from "./create-project"
import { inviteObserver, inviteStudent, withdrawSupervisor } from "./invite"
import { listMyProjects, stateOf, workspaceFirst } from "./list-projects"
import { projectSetup } from "./project-setup"
import { startPathOf } from "./start-path"
import { groupShown, listTeamGroups, ownDepartment } from "./team-group"
import { createWorld, EFUA, FORM, LECTURER, NOW, type People } from "./testing"
import { mayChangeForm, openProject } from "./with-project"

const world = createWorld()

const { database, ctx, start } = world

let who: People

beforeEach(async () => {
  who = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const projectOf = async (projectId: string) =>
  (await database.select().from(projects).where(eq(projects.id, projectId)))[0]!

const change = async (
  projectId: string,
  form: Partial<ProjectForm>,
  more: Partial<Parameters<typeof changeForm>[0]["input"]> & {
    actor?: string
    open?: typeof serviceTracks | []
  } = {}
) => {
  const { actor = who.kwaku, open = serviceTracks, ...input } = more

  return changeForm({
    ctx: ctx(actor),
    input: {
      projectId,
      revision: (await world.detailsOf(projectId)).revision,
      form: { ...FORM, ...form },
      ...input,
    },
    now: NOW,
    open,
  })
}

const close = (projectId: string, reason = "The semester ended") =>
  closeProject({
    ctx: ctx(who.kwaku),
    input: { projectId, reason },
    now: NOW,
  })

describe("starting a project", () => {
  it("saves the answers, the route, the ID and the leader, with their log lines", async () => {
    const id = await start(who.kwaku, who.workspace)

    expect(await projectOf(id)).toMatchObject({
      name: "Peeler",
      requestId: "IGA-2026-001",
      serviceTrack: "AC-PD",
      status: "active",
    })
    expect(await world.detailsOf(id)).toMatchObject({
      workspaceId: who.workspace,
      defenceDate: "2027-04-15",
      durationWeeks: 16,
      output: "machine",
      researchFirst: false,
      teamKind: "university_course",
      groupId: who.mechanical,
      groupName: null,
      readyAt: null,
      firstReadyAt: null,
      firstPhaseSubmittedAt: null,
    })
    expect(await world.rolesOf(id, who.kwaku)).toEqual(["PL"])
    expect(await world.accessLines(id)).toEqual([
      {
        action: "roles_added",
        actorId: who.kwaku,
        email: "student.lead@university.example",
        roles: ["PL"],
      },
    ])

    const lines = await world.auditLines(id)

    expect(lines.every(({ action }) => action === "created")).toBe(true)
    expect(lines).toContainEqual({
      action: "created",
      field: "request_id",
      oldValue: null,
      newValue: "IGA-2026-001",
      reason: null,
    })
  })

  it("keeps a typed department as text, and one typed as it is listed by its id", async () => {
    await world.setWorkspace(who.workspace, { plan: "studio_ai" })

    const typed = await start(who.kwaku, who.workspace, { group: "Civil, UG" })

    const listed = await start(who.kwaku, who.workspace, {
      group: "mechanical,  knust",
    })

    expect(await world.detailsOf(typed)).toMatchObject({
      groupId: null,
      groupName: "Civil, UG",
    })
    expect(await world.detailsOf(listed)).toMatchObject({
      groupId: who.mechanical,
      groupName: null,
    })
  })

  it("lists the departments and associations, and the student's own", async () => {
    expect(await listTeamGroups(database)).toEqual({
      departments: ["Mechanical, KNUST"],
      associations: ["MechEng Student Assoc."],
    })
    expect(await ownDepartment(database, who.kwaku)).toBe("Mechanical, KNUST")
    expect(await ownDepartment(database, who.ama)).toBeUndefined()
  })

  it("gives each project the next number, and starts again each year", async () => {
    await world.setWorkspace(who.workspace, { plan: "studio_ai" })

    const codes = []

    for (const now of [NOW, NOW, new Date("2027-01-02T00:00:00Z")]) {
      const { projectId } = await createProject({
        ctx: ctx(who.kwaku),
        input: { workspaceId: who.workspace, form: FORM },
        now,
      })

      codes.push((await projectOf(projectId)).requestId)
    }

    expect(codes).toEqual(["IGA-2026-001", "IGA-2026-002", "IGA-2027-001"])
  })

  it.each<[Partial<ProjectForm>, string, number]>([
    [{ output: "new_line" }, "AC-PR-B", 6],
    [{ researchFirst: "yes" }, "AC-RD", 8],
    [{ output: "research", researchFirst: "" }, "AC-RD", 8],
  ])("with every route open, %o gives %s", async (form, track, phases) => {
    const id = await start(who.kwaku, who.workspace, form)

    expect((await projectOf(id)).serviceTrack).toBe(track)

    // Both answers stay, as the design starts from them later.
    if (form.researchFirst === "yes") {
      expect(await world.detailsOf(id)).toMatchObject({
        output: "machine",
        researchFirst: true,
      })
    }

    const { dates } = await world.calendarForm(id)

    expect(Object.keys(dates)).toHaveLength(phases)
  })

  it("offers Improving a process, with the phases P1, P2, P6, P7 and P8", async () => {
    const { projectId } = await createProject({
      ctx: ctx(who.kwaku),
      input: {
        workspaceId: who.workspace,
        form: { ...FORM, output: "existing_process" },
      },
      now: NOW,
    })

    expect((await projectOf(projectId)).serviceTrack).toBe("AC-PR-A")
    expect(Object.keys((await world.calendarForm(projectId)).dates)).toEqual([
      "1",
      "2",
      "6",
      "7",
      "8",
    ])
  })

  it.each<Partial<ProjectForm>>([
    { output: "research", researchFirst: "" },
    { researchFirst: "yes" },
    { output: "new_line", researchFirst: "yes" },
  ])("offers research, with P1 to P8: %o", async (form) => {
    const { projectId } = await createProject({
      ctx: ctx(who.kwaku),
      input: { workspaceId: who.workspace, form: { ...FORM, ...form } },
      now: NOW,
    })

    expect((await projectOf(projectId)).serviceTrack).toBe("AC-RD")
    expect(Object.keys((await world.calendarForm(projectId)).dates)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ])
  })

  it("offers New process line, with the phases P3 to P8", async () => {
    const { projectId } = await createProject({
      ctx: ctx(who.kwaku),
      input: {
        workspaceId: who.workspace,
        form: { ...FORM, output: "new_line" },
      },
      now: NOW,
    })

    expect((await projectOf(projectId)).serviceTrack).toBe("AC-PR-B")
    expect(Object.keys((await world.calendarForm(projectId)).dates)).toEqual([
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ])
  })

  it("refuses a route that is not open, on the server", async () => {
    const open = ["AC-PD", "AC-PR-A", "AC-RD"] as const

    for (const form of [
      { output: "new_line" },
      { output: "new_line", researchFirst: "no" },
    ]) {
      await expect(
        createProject({
          ctx: ctx(who.kwaku),
          input: { workspaceId: who.workspace, form: { ...FORM, ...form } },
          now: NOW,
          open,
        }),
        JSON.stringify(form)
      ).rejects.toMatchObject({ message: "This route is not available yet." })
    }

    expect(await database.select().from(projects)).toEqual([])
  })

  it("is for a student of the workspace only", async () => {
    const lecturers = await world.addWorkspace(who.lecturer)

    await expect(start(who.lecturer, lecturers)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only a student can start a project.",
    })
    await expect(start(who.esi, who.workspace)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("stops at the plan's limit, and starts again once one is closed", async () => {
    const message = "Academy Free allows 1 active project."
    const id = await start(who.kwaku, who.workspace)

    const refused = async () => {
      const [{ workspace } = { workspace: undefined }] = await listWorkspacesOf(
        { ctx: ctx(who.kwaku) }
      )

      return whyNoNewProject(database, workspace!)
    }

    expect(await refused()).toBe(message)
    await expect(start(who.kwaku, who.workspace)).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message,
    })

    await database
      .update(projects)
      .set({ status: "on_hold" })
      .where(eq(projects.id, id))
    expect(await refused()).toBe(message)
    await database
      .update(projects)
      .set({ status: "active" })
      .where(eq(projects.id, id))

    await close(id)
    expect(await refused()).toBeUndefined()
    await expect(start(who.kwaku, who.workspace)).resolves.toBeDefined()
  })

  it("saves one of two started at once on a free workspace", async () => {
    const results = await Promise.allSettled([
      start(who.kwaku, who.workspace),
      start(who.kwaku, who.workspace),
    ])

    expect(results.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await database.select().from(projects)).toHaveLength(1)
    expect(await database.select().from(projectDetails)).toHaveLength(1)
  })
})

describe("who may open a project", () => {
  it("is whoever holds a role on it, and nobody else", async () => {
    const id = await start(who.kwaku, who.workspace, {
      teamKind: "student_association",
      group: "MechEng Student Assoc.",
    })

    await world.join(id, who.kwaku, who.esi)
    await inviteObserver({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        ...(await world.emailOf(who.akua)),
        kind: "mentor",
      },
      now: NOW,
    })
    await world.accept(id, who.akua)

    const open = (actor: string, projectId = id) =>
      openProject({ ctx: ctx(actor), input: { projectId } })

    expect(await open(who.kwaku)).toMatchObject({
      roles: ["PL"],
      isLeader: true,
    })
    expect(await open(who.esi)).toMatchObject({
      roles: ["DE"],
      isLeader: false,
    })
    expect(await open(who.akua)).toMatchObject({ roles: ["Mentor"] })

    // In the workspace, but on no project of it.
    await database.pool.query(
      "INSERT INTO workspace_members (workspace_id, person_id, role) VALUES ($1, $2, 'member')",
      [who.workspace, who.abena]
    )

    for (const actor of [who.abena, who.ama, who.lecturer]) {
      await expect(open(actor)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Page not found",
      })
    }

    for (const projectId of ["nothing", randomUUID()]) {
      await expect(open(who.kwaku, projectId)).rejects.toMatchObject({
        code: "NOT_FOUND",
      })
    }

    // Each change goes through the same gate.
    await expect(change(id, {}, { actor: who.ama })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    await expect(change(id, {}, { actor: who.esi })).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Only the Project Lead can do this.",
    })
  })
})

describe("changing the form", () => {
  let id: string

  beforeEach(async () => {
    id = await start(who.kwaku, who.workspace)
  })

  it("saves each change with a line in the log", async () => {
    await change(id, { title: "Better peeler", durationWeeks: "20" })

    expect((await projectOf(id)).name).toBe("Better peeler")
    expect((await world.detailsOf(id)).durationWeeks).toBe(20)
    expect(
      (await world.auditLines(id)).filter(({ action }) => action === "updated")
    ).toEqual([
      expect.objectContaining({
        field: "name",
        oldValue: "Peeler",
        newValue: "Better peeler",
      }),
      expect.objectContaining({
        field: "durationWeeks",
        oldValue: 16,
        newValue: 20,
      }),
    ])
  })

  it("refuses a form that someone saved since", async () => {
    const { revision } = await world.detailsOf(id)

    await change(id, { title: "First" })
    await expect(
      change(id, { title: "Second" }, { revision })
    ).rejects.toMatchObject({ message: "The form changed. Reload the page." })
    expect((await projectOf(id)).name).toBe("First")
  })

  it("asks before another route, which clears the calendar of a ready project", async () => {
    await world.join(id, who.kwaku, who.esi)
    await world.makeReady(id, who.kwaku, who.lecturer)
    expect((await world.detailsOf(id)).readyAt).toEqual(NOW)
    await world.quiet()

    await expect(change(id, { output: "new_line" })).rejects.toMatchObject({
      message: "Change the route to New process line?",
    })
    expect((await projectOf(id)).serviceTrack).toBe("AC-PD")

    await change(id, { output: "new_line" }, { newRoute: "AC-PR-B" })

    expect((await projectOf(id)).serviceTrack).toBe("AC-PR-B")
    expect(await calendarsOf(database, id)).toEqual({})
    expect(await world.detailsOf(id)).toMatchObject({
      readyAt: null,
      firstReadyAt: NOW,
    })
    expect(await projectSetup(database, id)).toMatchObject({
      calendar: { isDone: false, missing: "Not proposed yet" },
      isReady: false,
    })

    const title = "The route of Peeler is now New process line"

    expect(await world.bellOf(who.esi)).toMatchObject([{ title }])
    expect(await world.bellOf(who.lecturer)).toMatchObject([{ title }])
    expect(await world.bellOf(who.kwaku)).toEqual([])

    // A new calendar makes it ready again.
    await world.propose(id, who.kwaku)
    await world.agree(id, who.lecturer)
    expect((await world.detailsOf(id)).readyAt).toEqual(NOW)
  })

  it("does not ask when the answers give the same stored route", async () => {
    await change(id, { researchFirst: "yes" }, { newRoute: "AC-RD" })
    await change(id, { output: "new_line", researchFirst: "yes" })

    expect(await world.detailsOf(id)).toMatchObject({
      output: "new_line",
      researchFirst: true,
    })
  })

  it("refuses a closed route, but keeps the project's own", async () => {
    await expect(
      change(id, { output: "new_line" }, { newRoute: "AC-PR-B", open: [] })
    ).rejects.toMatchObject({ message: "This route is not available yet." })

    await change(id, { output: "new_line" }, { newRoute: "AC-PR-B" })
    await change(id, { output: "new_line", title: "Line" }, { open: [] })
    expect(await projectOf(id)).toMatchObject({
      name: "Line",
      serviceTrack: "AC-PR-B",
    })
  })

  describe("the defence date and the weeks", () => {
    const targets = async () => {
      const { open, agreed } = await calendarsOf(database, id)

      return [...(await datesOf(database, (open ?? agreed)!.id)).values()]
    }

    it("refuses a day not after the start date", async () => {
      await saveCalendar({
        ctx: ctx(who.kwaku),
        input: { projectId: id, form: await world.calendarForm(id) },
      })

      await expect(
        change(id, { defenceDate: "2027-01-04" })
      ).rejects.toMatchObject({
        message: "The defence must be after the start date, 4 Jan 2027.",
      })
    })

    for (const form of [
      { defenceDate: "2027-05-14" },
      { durationWeeks: "18" },
    ]) {
      const what = Object.keys(form)[0]

      it(`keep a draft's dates (${what})`, async () => {
        await saveCalendar({
          ctx: ctx(who.kwaku),
          input: { projectId: id, form: await world.calendarForm(id) },
        })

        const before = await targets()
        const calendar = await world.openCalendar(id)

        await change(id, form)
        expect(await targets()).toEqual(before)
        expect(await world.openCalendar(id)).toEqual(calendar)
      })

      it(`make a proposed calendar a draft (${what})`, async () => {
        await world.inviteLecturer(id, who.kwaku)
        await world.accept(id, who.lecturer)
        await world.propose(id, who.kwaku)

        const before = await targets()
        const seen = await world.seenOf(id)

        await change(id, form)
        expect((await world.openCalendar(id))!.status).toBe("draft")
        expect(await targets()).toEqual(before)
        // Whoever had it open is told, and cannot agree it.
        expect(await world.seenOf(id)).not.toEqual(seen)
      })

      it(`leave an agreed calendar in force (${what})`, async () => {
        await world.makeReady(id, who.kwaku, who.lecturer)

        const before = await targets()
        const { agreed } = await calendarsOf(database, id)

        await change(id, form)
        expect(await calendarsOf(database, id)).toEqual({ agreed })
        expect(await targets()).toEqual(before)
        expect((await world.detailsOf(id)).readyAt).toEqual(NOW)
      })
    }

    it("leaves a proposed calendar alone when neither changes", async () => {
      await world.inviteLecturer(id, who.kwaku)
      await world.accept(id, who.lecturer)
      await world.propose(id, who.kwaku)
      await change(id, { title: "Other" })
      expect((await world.openCalendar(id))!.status).toBe("proposed")
    })
  })

  it("keeps the kind of team and its department while a supervisor is there", async () => {
    const message =
      "Withdraw the supervisor first, then change the kind of team."

    const forms = [
      { teamKind: "independent", group: "" },
      { group: "Civil, UG" },
    ]

    // Waiting, then confirmed.
    for (const supervisor of [EFUA, LECTURER]) {
      await world.inviteLecturer(id, who.kwaku, supervisor)

      for (const form of forms) {
        await expect(change(id, form)).rejects.toMatchObject({ message })
      }
    }

    // Anything else can change.
    await change(id, { title: "Other" })
    await withdrawSupervisor({ ctx: ctx(who.kwaku), input: { projectId: id } })
    await change(id, forms[0]!)
    expect(await world.detailsOf(id)).toMatchObject({
      teamKind: "independent",
      groupId: null,
      groupName: null,
    })
  })

  it("keeps the kind of team while a mentor is invited or there", async () => {
    const message =
      "Remove the association mentors first, then change the kind of team."

    const association = {
      teamKind: "student_association",
      group: "MechEng Student Assoc.",
    }

    await change(id, association)
    await inviteObserver({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        ...(await world.emailOf(who.akua)),
        kind: "mentor",
      },
      now: NOW,
    })
    await expect(change(id, {})).rejects.toMatchObject({ message })
    await world.accept(id, who.akua)
    await expect(change(id, {})).rejects.toMatchObject({ message })
    await change(id, { ...association, title: "Other" })

    await leaveProject({ ctx: ctx(who.akua), input: { projectId: id } })
    await change(id, {})
    expect((await world.detailsOf(id)).teamKind).toBe("university_course")
  })

  it("keeps a department whose name changed since", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await database.pool.query(
      "UPDATE supervisor_groups SET university = 'KNUST Kumasi' WHERE id = $1",
      [who.mechanical]
    )

    const shown = await groupShown(database, await world.detailsOf(id))

    expect(shown).toBe("Mechanical, KNUST Kumasi")
    await change(id, { group: shown, title: "Other" })
    expect((await world.detailsOf(id)).groupId).toBe(who.mechanical)
  })

  it("changes nothing once the first phase has been submitted", async () => {
    await database
      .update(projectDetails)
      .set({ firstPhaseSubmittedAt: NOW })
      .where(eq(projectDetails.projectId, id))

    const message =
      "The first phase has been submitted, so the form cannot change."

    await expect(change(id, { title: "Other" })).rejects.toMatchObject({
      message,
    })
    await expect(
      change(id, { output: "new_line" }, { newRoute: "AC-PR-B" })
    ).rejects.toMatchObject({ message })
    expect(await projectOf(id)).toMatchObject({
      name: "Peeler",
      serviceTrack: "AC-PD",
    })
    expect(
      mayChangeForm(
        await openProject({ ctx: ctx(who.kwaku), input: { projectId: id } })
      )
    ).toBe(false)
  })
})

describe("what must be ready", () => {
  let id: string

  const setup = () => projectSetup(database, id)

  beforeEach(async () => {
    id = await start(who.kwaku, who.workspace)
  })

  it("starts with the form and the team done", async () => {
    expect(await setup()).toEqual({
      form: { isDone: true },
      team: { isDone: true },
      supervisor: { isDone: false, missing: "No supervisor yet" },
      calendar: { isDone: false, missing: "Not proposed yet" },
      isReady: false,
    })
  })

  it("says so of a project with no form and nobody on it", async () => {
    const [bare] = await database
      .insert(projects)
      .values({ name: "Bare", requestId: "bare", serviceTrack: "AC-PD" })
      .returning()

    expect(await projectSetup(database, bare!.id)).toMatchObject({
      form: { isDone: false, missing: "Not complete" },
      team: { isDone: false, missing: "No student yet" },
    })
  })

  it("is ready with four students, a confirmed supervisor who accepted and an agreed calendar", async () => {
    for (const student of [who.esi, who.abena, who.yaw]) {
      await world.join(id, who.kwaku, student)
    }

    await world.makeReady(id, who.kwaku, who.lecturer)

    expect((await setup()).isReady).toBe(true)
  })

  it("waits for a confirmed supervisor to accept", async () => {
    await world.inviteLecturer(id, who.kwaku)

    expect((await setup()).supervisor).toEqual({
      isDone: false,
      missing: "Has not accepted yet",
    })
  })

  it("waits for a supervisor who accepted to be confirmed, or says why they were not", async () => {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)
    expect((await setup()).supervisor).toMatchObject({
      missing: "Waiting to be confirmed",
      waitsFor: "contact",
    })

    const [request] = await world.requestsOf(id)

    await decideRequest({
      ctx: ctx(who.akua),
      input: { requestId: request!.id, decision: "refuse", reason: "Unknown" },
    })
    expect((await setup()).supervisor).toEqual({
      isDone: false,
      missing: "Not confirmed",
      reason: "Unknown",
    })
  })

  it("is not held up by a student who is only invited", async () => {
    await inviteStudent({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        ...(await world.emailOf(who.esi)),
        roles: ["DE"],
      },
      now: NOW,
    })
    await world.makeReady(id, who.kwaku, who.lecturer)

    expect((await setup()).isReady).toBe(true)
  })
})

describe("closing a project", () => {
  it("needs a reason from the leader", async () => {
    const id = await start(who.kwaku, who.workspace)

    await world.join(id, who.kwaku, who.esi)
    await expect(close(id, "  ")).rejects.toMatchObject({
      message: "Say why the project closes.",
    })
    await expect(close(id, "a".repeat(501))).rejects.toMatchObject({
      message: "Use at most 500 characters.",
    })
    await expect(
      closeProject({
        ctx: ctx(who.esi),
        input: { projectId: id, reason: "Mine" },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("ends open invitations and a waiting request, tells everyone, and refuses every later change", async () => {
    const id = await start(who.kwaku, who.workspace)

    await world.join(id, who.kwaku, who.esi)
    await inviteStudent({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        ...(await world.emailOf(who.yaw)),
        roles: ["AN"],
      },
      now: NOW,
    })
    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.quiet()
    await close(id)

    expect((await projectOf(id)).status).toBe("closed")
    expect(await world.auditLines(id)).toContainEqual({
      action: "transitioned",
      field: "status",
      oldValue: "active",
      newValue: "closed",
      reason: "The semester ended",
    })

    for (const email of ["analysis.eng@university.example", EFUA.email]) {
      expect((await world.invitationOf(id, email)).status).toBe("withdrawn")
    }

    expect(await world.requestsOf(id)).toMatchObject([{ status: "withdrawn" }])
    expect(await world.bellOf(who.esi)).toMatchObject([
      {
        kind: "project_closed",
        title: "Peeler is closed",
        text: "The semester ended",
      },
    ])
    expect(await world.bellOf(who.kwaku)).toEqual([])

    const input = { projectId: id }

    for (const write of [
      () => change(id, { title: "Other" }),
      () => close(id),
      () => world.inviteLecturer(id, who.kwaku),
      () => withdrawSupervisor({ ctx: ctx(who.kwaku), input }),
      () => leaveProject({ ctx: ctx(who.esi), input }),
      () =>
        changeRoles({
          ctx: ctx(who.kwaku),
          input: { ...input, personId: who.esi, roles: ["TE"] },
        }),
      () =>
        saveCalendar({
          ctx: ctx(who.kwaku),
          input: { ...input, form: { startDate: "", dates: {} } },
        }),
    ]) {
      await expect(write()).rejects.toMatchObject({
        message: "This project is closed.",
      })
    }

    // It stays readable.
    await expect(
      openProject({ ctx: ctx(who.esi), input })
    ).resolves.toBeDefined()
  })

  it("keeps a confirmed supervisor, who is told", async () => {
    const id = await start(who.kwaku, who.workspace)

    await world.makeReady(id, who.kwaku, who.lecturer)
    await world.quiet()
    await close(id)

    expect(await world.rolesOf(id, who.lecturer)).toEqual(["SUP"])
    expect(await world.bellOf(who.lecturer)).toMatchObject([
      { title: "Peeler is closed" },
    ])
  })
})

describe("the list of projects", () => {
  it("says Finished for one that is completed, and Closed for one that was closed", () => {
    const named = (status: "active" | "completed" | "closed") =>
      projectStateNames[stateOf({ status }, { readyAt: NOW })]

    expect(named("active")).toBe("Ready")
    expect(named("completed")).toBe("Finished")
    expect(named("closed")).toBe("Closed")
  })

  it("has the workspace's first, then the others with their workspace, and closed ones last", async () => {
    await world.setWorkspace(who.workspace, { plan: "studio_ai" })

    const own = await start(who.kwaku, who.workspace, { title: "Slicer" })
    const closed = await start(who.kwaku, who.workspace, { title: "Anvil" })
    const esis = await world.addWorkspace(who.esi, "Esi's")
    const other = await start(who.esi, esis, { title: "Dryer" })
    const read = await world.addWorkspace(who.abena, "Abena's")
    const observed = await start(who.abena, read, { title: "Crane" })

    await close(closed)
    await world.join(other, who.esi, who.kwaku, ["DE", "CA"])
    await inviteObserver({
      ctx: ctx(who.abena),
      input: {
        projectId: observed,
        ...(await world.emailOf(who.kwaku)),
        kind: "observer",
      },
      now: NOW,
    })
    await world.accept(observed, who.kwaku)

    const list = await listMyProjects({
      ctx: ctx(who.kwaku),
      input: { workspaceId: who.workspace },
    })

    expect(list.map(({ id }) => id)).toEqual([own, observed, other, closed])
    expect(list[2]).toMatchObject({
      roles: ["DE", "CA"],
      route: "Product design",
      state: "setting_up",
      workspace: { name: "Esi's" },
    })
    // Not in it, so it is not named.
    expect(list[1]!.workspace).toBeUndefined()
    expect(list[3]!.state).toBe("closed")

    // The page of a workspace puts the list it already has in the same order.
    const all = await listMyProjects({ ctx: ctx(who.kwaku), input: {} })

    expect(workspaceFirst(all, who.workspace)).toEqual(list)
  })

  it("shows IMHOGEN's staff no more than their own", async () => {
    await start(who.kwaku, who.workspace)

    expect(await listMyProjects({ ctx: ctx(who.ama), input: {} })).toEqual([])
  })
})

describe("where / and the link back lead", () => {
  const back = async (actor: string, workspaceId: string) =>
    backPathOf(await listWorkspacesOf({ ctx: ctx(actor) }), workspaceId)

  it.each<[string, () => string, () => string]>([
    ["a student", () => who.kwaku, () => `/w/${who.workspace}`],
    ["IMHOGEN's staff", () => who.ama, () => "/supervisors"],
    ["a contact with no workspace", () => who.akua, () => "/supervisors"],
    ["a supervisor with none", () => who.lecturer, () => "/projects"],
  ])("/ for %s", async (_name, person, path) => {
    expect(await startPathOf(ctx(person()))).toBe(path())
  })

  it("/ opens the workspace of a contact who has one, but never of staff", async () => {
    const theirs = await world.addWorkspace(who.akua)

    await world.addWorkspace(who.ama)

    expect(await startPathOf(ctx(who.akua))).toBe(`/w/${theirs}`)
    expect(await startPathOf(ctx(who.ama))).toBe("/supervisors")
  })

  it("the link back opens the project's workspace, else the person's first, else every project", async () => {
    const own = await world.addWorkspace(who.esi)

    // Esi joins Kwaku's second, and a lecturer has none.
    await world.join(await start(who.kwaku, who.workspace), who.kwaku, who.esi)

    expect(await back(who.esi, who.workspace)).toBe(`/w/${who.workspace}`)
    expect(await back(who.esi, randomUUID())).toBe(`/w/${own}`)
    expect(await back(who.lecturer, who.workspace)).toBe("/projects")
    expect(await back(who.ama, who.workspace)).toBe("/projects")
    expect(await back(who.akua, who.workspace)).toBe("/projects")
  })
})

describe("workspaceFirst", () => {
  const listed = (
    id: string,
    state: "ready" | "setting_up" | "closed" | "completed",
    workspace?: string
  ) => ({
    id,
    state,
    workspace: workspace ? { id: workspace, name: "" } : undefined,
  })

  const names = [
    listed("a", "completed", "here"),
    listed("b", "ready", "there"),
    listed("c", "setting_up", "here"),
    listed("d", "ready"),
    listed("e", "closed", "there"),
    listed("f", "ready", "here"),
  ]

  const ids = (workspaceId?: string) =>
    workspaceFirst(names, workspaceId).map(({ id }) => id)

  it("puts those of the workspace first, then the others, each as they came", () => {
    expect(ids("here")).toEqual(["c", "f", "b", "d", "a", "e"])
  })

  it("puts finished and closed ones last, those of the workspace before the others", () => {
    expect(ids("there")).toEqual(["b", "c", "d", "f", "e", "a"])
  })

  it("keeps the order with no workspace, but for finished and closed ones", () => {
    expect(ids()).toEqual(["b", "c", "d", "f", "a", "e"])
  })

  it("leaves the list it was given as it is", () => {
    ids("here")
    expect(names.map(({ id }) => id).join("")).toBe("abcdef")
  })
})
