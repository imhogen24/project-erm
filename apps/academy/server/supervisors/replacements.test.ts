import { systemActor } from "@imhogen/engine/system"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { listReviews } from "@/server/phases/read-reviews"
import { refused } from "@/server/phases/testing"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { changeForm } from "@/server/projects/change-form"
import { closeProject } from "@/server/projects/close-project"
import { sendAgain, withdrawSupervisor } from "@/server/projects/invite"
import { EFUA, FORM, LECTURER, NOW } from "@/server/projects/testing"

import { recheckSupervisor } from "./confirmed-supervisor"
import { createReplacementWorld, typed, type ReplacingTeam } from "./testing"

// Some take a project through two phases, which is slow while other files run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createReplacementWorld()

const { database, ctx } = world

let team: ReplacingTeam

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const STUDENT =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const FIXED =
  "The first phase is open, so the supervisor cannot be changed here."

const BEING_CHOSEN =
  "A new supervisor is being chosen, so this cannot change now."

const YAA = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const TOMORROW = new Date("2026-12-11T09:00:00Z")

// Their account turns out to be a student's.
const becomesStudent = (personId: string) =>
  database.pool.query(
    "UPDATE person_profiles SET persona = 'student' WHERE person_id = $1",
    [personId]
  )

const recheck = (projectId = team.id) =>
  recheckSupervisor({
    ctx: { database, transport: world.transport() },
    input: { projectId },
    now: TOMORROW,
  })

const statusOnTeams = async () =>
  (await world.teamsOf(team.akua)).map(({ status }) => status)

const invite = () => world.inviteLecturer(team.id, team.kwaku, YAA)

const changeKind = async (projectId: string, leader: string) =>
  changeForm({
    ctx: ctx(leader),
    input: {
      projectId,
      revision: (await world.detailsOf(projectId)).revision,
      form: { ...FORM, teamKind: "independent", group: "" },
    },
    now: NOW,
  })

describe("accepting", () => {
  it("completes the replacement, and the phase that waits is theirs to decide", async () => {
    await world.submitted(team)
    await world.replace(team, team.akua)
    await world.quiet()

    expect(await world.accept(team.id, team.efua, TOMORROW)).toEqual({
      projectId: team.id,
      hasReview: true,
    })
    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "done", endedAt: TOMORROW },
    ])
    expect(await statusOnTeams()).toEqual([{ kind: "in_place" }])

    const title = `${EFUA.name} accepted to supervise Peeler`

    // The leader and whoever chose them, in the bell alone.
    expect(await world.bellOf(team.kwaku)).toEqual([
      {
        kind: "invitation_answered",
        title,
        text: null,
        path: `/projects/${team.id}/team`,
      },
    ])
    expect(await world.bellOf(team.akua)).toMatchObject([
      { title, path: "/supervisors/teams" },
    ])
    expect(await world.bellOf(team.esi)).toEqual([])
    expect(world.sent()).toEqual([])

    const { waiting } = await listReviews({ ctx: ctx(team.efua) })

    expect(waiting).toMatchObject([
      { project: { name: "Peeler" }, submittedAt: NOW },
    ])

    const { signOffs } = await world.view(team, team.kwaku)

    expect(signOffs.map(({ names, decision }) => [names, decision])).toEqual([
      [["Kwaku Boateng"], "Approved"],
      [["Esi Mansah"], "Approved"],
      [["Abena Darkoa"], "Approved"],
      [[EFUA.name], "Pending"],
    ])

    await world.approve(team, team.efua)
    expect(await world.phaseState(team, "02B")).toBe("open")
  })

  it("leaves a change request that waits to them, and not to the old one", async () => {
    await world.submitted(team)
    await world.approve(team, team.lecturer)
    await world.ask(team, team.kwaku)

    const decide = (actor: string) =>
      refused(world.reopen(team, actor, TOMORROW))

    await world.replace(team, team.akua)
    expect(await decide(team.lecturer)).toBe("Page not found")
    expect(await decide(team.efua)).toBe("Page not found")

    await world.accept(team.id, team.efua)
    expect((await listReviews({ ctx: ctx(team.efua) })).changes).toMatchObject([
      { project: { name: "Peeler" } },
    ])
    expect(await decide(team.efua)).toBe("it was not refused")
    expect(await world.requests(team)).toMatchObject([
      { status: "approved", decidedBy: team.efua },
    ])
  })

  it("leads to the project when no phase is in review", async () => {
    await world.replace(team, team.akua)

    expect(await world.accept(team.id, team.efua)).toEqual({
      projectId: team.id,
      hasReview: false,
    })
  })

  it("leaves an approved phase under the old name, and the next one is theirs", async () => {
    await world.submitted(team)
    await world.approve(team, team.lecturer)
    await world.replace(team, team.akua)
    await world.accept(team.id, team.efua)

    const approved = async () =>
      (await world.view(team, team.kwaku)).signOffs.at(-1)

    expect(await approved()).toMatchObject({
      names: [LECTURER.name],
      decision: "Approved",
      date: NOW,
    })

    await world.fillConcepts(team)
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, NOW, "02B")
    await world.approve(team, team.efua, { workbook: "02B" })

    expect(await world.phaseState(team, "02B")).toBe("approved")
    expect(
      (await world.submissions(team)).map((each) => each.decidedBy)
    ).toEqual(expect.arrayContaining([team.lecturer, team.efua]))
    expect(await approved()).toMatchObject({ names: [LECTURER.name] })
  })

  it("lets them agree the calendar of a route that changed after the project was ready", async () => {
    await world.changeRoute(team, "existing_process", "AC-PR-A")

    expect((await world.detailsOf(team.id)).readyAt).toBeNull()
    expect(await world.teamsOf(team.akua)).toMatchObject([
      { status: { kind: "in_place" }, waiting: undefined },
    ])

    await world.replace(team, team.akua)
    await world.accept(team.id, team.efua)
    await world.propose(team.id, team.kwaku)
    await world.agree(team.id, team.efua)

    expect((await world.detailsOf(team.id)).readyAt).toEqual(NOW)
    expect(await world.phaseState(team, "03A")).toBe("open")
  })
})

describe("the team's page", () => {
  it("shows the chosen one as pending, whom the leader can only remind", async () => {
    await world.replace(team, team.akua)

    const { supervisor, may } = await world.seenBy(team, team.kwaku)

    expect(supervisor).toMatchObject({
      name: EFUA.name,
      title: EFUA.title,
      invite: { status: "pending" },
      confirmation: { status: "confirmed" },
    })
    expect(may.changeSupervisor).toBe(false)

    await world.quiet()
    await sendAgain({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, invitationId: supervisor!.invitationId! },
      now: TOMORROW,
    })
    expect(world.sent()).toEqual([
      [EFUA.email, "Kwaku Boateng invites you to Peeler"],
    ])
  })

  it("lists who supervised before, from when to when, and never who did not accept", async () => {
    expect((await world.seenBy(team, team.kwaku)).earlierSupervisors).toEqual(
      []
    )

    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }), {
      now: TOMORROW,
    })
    await world.replace(team, team.akua, typed(EFUA), { now: TOMORROW })

    const { earlierSupervisors } = await world.seenBy(team, team.esi)

    expect(earlierSupervisors).toEqual([
      {
        id: expect.any(String),
        name: LECTURER.name,
        from: NOW,
        to: TOMORROW,
      },
    ])
  })

  it("lists someone who supervised twice, twice", async () => {
    const day = (date: string) => new Date(`2026-12-${date}T09:00:00Z`)

    await world.replace(team, team.akua, typed(EFUA), { now: day("11") })
    await world.accept(team.id, team.efua, day("14"))
    await world.replace(team, team.akua, typed(LECTURER), { now: day("15") })
    await world.accept(team.id, team.lecturer, day("16"))
    await world.replace(team, team.akua, typed(EFUA), { now: day("17") })

    const { earlierSupervisors } = await world.seenBy(team, team.kwaku)

    expect(
      earlierSupervisors.map(({ name, from, to }) => [
        name,
        from.getUTCDate(),
        to.getUTCDate(),
      ])
    ).toEqual([
      [LECTURER.name, 10, 11],
      [EFUA.name, 14, 15],
      [LECTURER.name, 16, 17],
    ])
  })
})

describe("the supervisor's row of the sign-off", () => {
  const problem = async (workbook?: string) =>
    (await world.view(team, team.kwaku, workbook)).signOffs.at(-1)!.problem

  it("says who has not accepted, and that somebody is being chosen", async () => {
    await world.submitted(team)
    expect(await problem()).toBeUndefined()

    await world.replace(team, team.akua)
    expect(await problem()).toBe(`${EFUA.name} has not accepted yet.`)

    await world.decline(team, team.efua)
    expect(await problem()).toBe("A new supervisor is being chosen.")
  })

  it("says the same when the team submits meanwhile", async () => {
    await world.complete(team)
    await world.signAll(team)
    await world.replace(team, team.akua)

    expect(await refused(world.submit(team, team.kwaku))).toBe(
      `${EFUA.name} has not accepted yet.`
    )
  })
})

describe("declining", () => {
  it("leaves the project with nobody, to be chosen again by the contact", async () => {
    await world.submitted(team)
    await world.replace(team, team.akua)
    await world.quiet()
    await world.decline(team, team.efua)

    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "choosing", endedAt: null },
    ])
    expect(
      (await world.requestsOf(team.id)).map((each) => each.status)
    ).toEqual(["withdrawn", "withdrawn"])
    expect(await statusOnTeams()).toEqual([
      { kind: "declined", name: EFUA.name },
    ])
    expect(await world.phaseState(team)).toBe("in_review")

    const title = `${EFUA.name} declined to supervise Peeler`

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "supervisor_declined",
          title,
          text: null,
          path: `/projects/${team.id}/team`,
        },
      ])
    }

    expect(await world.bellOf(team.akua)).toMatchObject([
      { kind: "supervisor_declined", title, path: "/supervisors/teams" },
    ])
    // The leader cannot invite anyone, so is not asked to.
    expect(world.sent()).toEqual([[AKUA, title]])
    expect(world.transport().sent[0]!.text).toContain("Choose someone else")

    await world.replace(
      team,
      team.akua,
      typed(YAA, { reason: "", details: "", isOnStaff: true })
    )
    expect(await statusOnTeams()).toMatchObject([
      { kind: "waiting", name: YAA.name },
    ])
  })

  it("tells each chooser of each decline, though the replacement is the same", async () => {
    const yaa = await world.addPerson(YAA.name, YAA.email, "lecturer")

    await world.replace(team, team.akua)
    await world.decline(team, team.efua)
    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }))
    await world.quiet()
    await world.decline(team, yaa)

    expect(world.sent()).toEqual([
      [AKUA, `${YAA.name} declined to supervise Peeler`],
    ])
  })
})

const AKUA = "department.contact@university.example"

describe("a supervisor the student rule refuses", () => {
  it("after they accepted, leaves a replacement the System opened, to be chosen", async () => {
    await becomesStudent(team.lecturer)
    await world.quiet()

    expect(await recheck()).toBe(true)
    expect(await world.replacementsOf(team)).toMatchObject([
      {
        reason: "cannot_supervise",
        details: null,
        openedBy: systemActor,
        status: "choosing",
        newRequestId: null,
      },
    ])
    expect(await statusOnTeams()).toEqual([
      { kind: "refused", name: LECTURER.name },
    ])

    const { may, supervisor } = await world.seenBy(team, team.kwaku)

    expect(may.changeSupervisor).toBe(false)
    expect(supervisor?.confirmation.status).toBe("refused")
    expect(await refused(invite())).toBe(FIXED)

    const title = `${LECTURER.name} was not confirmed for Peeler`

    expect(await world.bellOf(team.kwaku)).toMatchObject([
      { title, text: STUDENT, path: `/projects/${team.id}/team` },
    ])

    for (const chooser of [team.ama, team.akua]) {
      expect(await world.bellOf(chooser)).toMatchObject([
        { title, text: STUDENT, path: "/supervisors/teams" },
      ])
    }

    expect(world.sent()).toEqual([
      ["student.lead@university.example", title],
      ["ops@imhogen.example", title],
      [AKUA, title],
    ])

    await world.replace(team, team.akua)
    expect((await world.replacedLines())[0]).toMatchObject({
      reason: "Can no longer supervise",
      actorId: team.akua,
    })
  })

  it("before they accepted, takes the open replacement back to be chosen", async () => {
    await world.replace(team, team.akua)
    await becomesStudent(team.efua)

    expect(await recheck()).toBe(true)
    expect(await world.replacementsOf(team)).toMatchObject([
      { reason: "has_left", status: "choosing" },
    ])
    expect(await statusOnTeams()).toEqual([
      { kind: "refused", name: EFUA.name },
    ])
    expect((await world.invitationOf(team.id, EFUA.email)).status).toBe(
      "withdrawn"
    )
    expect((await world.seenBy(team, team.kwaku)).may.changeSupervisor).toBe(
      false
    )
    expect(await refused(invite())).toBe(FIXED)
  })

  it("as they press Accept, takes the replacement back and tells who may choose", async () => {
    await world.replace(team, team.akua)
    await becomesStudent(team.efua)
    await world.quiet()

    expect(await refused(world.accept(team.id, team.efua))).toBe(STUDENT)
    expect(await world.rolesOf(team.id, team.efua)).toEqual([])
    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "choosing", endedAt: null },
    ])
    expect(await statusOnTeams()).toEqual([
      { kind: "refused", name: EFUA.name },
    ])

    const title = `${EFUA.name} was not confirmed for Peeler`

    expect(world.sent()).toEqual([
      ["student.lead@university.example", title],
      ["ops@imhogen.example", title],
      [AKUA, title],
    ])

    for (const chooser of [team.ama, team.akua]) {
      expect(await world.bellOf(chooser)).toMatchObject([
        { title, path: "/supervisors/teams" },
      ])
    }
  })

  it("before the first phase opened, is the leader's to replace as before", async () => {
    const id = await world.start(team.kofi, await world.addWorkspace(team.kofi))

    await world.inviteLecturer(id, team.kofi)
    await becomesStudent(team.lecturer)
    await world.quiet()

    expect(await recheck(id)).toBe(true)
    expect(await world.replacementsOf({ id })).toEqual([])
    expect(await world.bellOf(team.akua)).toEqual([])
    expect(await world.bellOf(team.ama)).toMatchObject([
      { path: "/supervisors" },
    ])
    expect((await world.seenBy({ id }, team.kofi)).may.changeSupervisor).toBe(
      true
    )
    await world.inviteLecturer(id, team.kofi, EFUA)
  })

  it("on a closed project opens nothing", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })
    await becomesStudent(team.lecturer)
    await recheck()

    expect(await world.replacementsOf(team)).toEqual([])
  })

  it("who accepts at that very moment never waits for the check, nor it for them", async () => {
    await world.replace(team, team.akua)
    await Promise.all([world.accept(team.id, team.efua), recheck()])

    expect(await world.replacementsOf(team)).toMatchObject([{ status: "done" }])
  })
})

describe("the leader, while a replacement is open", () => {
  it("neither invites nor withdraws a supervisor", async () => {
    const withdraw = () =>
      refused(
        withdrawSupervisor({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id },
        })
      )

    await world.replace(team, team.akua)
    expect(await refused(invite())).toBe(FIXED)
    expect(await withdraw()).toBe(FIXED)

    await world.decline(team, team.efua)
    expect(await refused(invite())).toBe(FIXED)
    expect(await withdraw()).toBe(FIXED)
  })

  it("does not change the kind of team or its group, and still changes the rest", async () => {
    await world.replace(team, team.akua)
    await world.decline(team, team.efua)

    expect(await refused(changeKind(team.id, team.kwaku))).toBe(BEING_CHOSEN)

    const { revision } = await world.detailsOf(team.id)

    const save = (form: Partial<typeof FORM>) =>
      changeForm({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, revision, form: { ...FORM, ...form } },
        now: NOW,
      })

    expect(await refused(save({ group: "Chemical, KNUST" }))).toBe(BEING_CHOSEN)
    await save({ title: "A better peeler" })
  })

  it("does both before the first phase opened", async () => {
    const id = await world.start(team.kofi, await world.addWorkspace(team.kofi))

    await world.inviteLecturer(id, team.kofi)
    await withdrawSupervisor({ ctx: ctx(team.kofi), input: { projectId: id } })
    await changeKind(id, team.kofi)
    await world.inviteLecturer(id, team.kofi, YAA)

    expect((await world.detailsOf(id)).teamKind).toBe("independent")
  })

  it("closes the project, which ends the replacement", async () => {
    await world.replace(team, team.akua)

    const { id: invitationId } = await world.invitationOf(team.id, EFUA.email)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
      now: TOMORROW,
    })

    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "ended", endedAt: TOMORROW },
    ])
    expect(
      await refused(
        acceptInvitation({ ctx: ctx(team.efua), input: { invitationId } })
      )
    ).toBe("This invitation is no longer open.")
  })
})
