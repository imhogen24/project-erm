import type { ActionContext } from "@imhogen/engine/context"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  auditLog,
  emailLog,
  people,
  personProfiles,
  personProjectRoles,
  projectInvitations,
  supervisorRequests,
  workspaceLog,
  workspaceMembers,
} from "@/db/schema"
import type {
  LeaderFields,
  ObserverInvite,
  StudentInvite,
} from "@/lib/invitation-fields"
import { decideRequest } from "@/server/supervisors/decide-request"
import { countRequests } from "@/server/supervisors/read-requests"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"

import { acceptInvitation, declineInvitation } from "./answer-invitation"
import {
  changeRoles,
  leaveProject,
  nameLeader,
  removePerson,
} from "./change-people"
import {
  inviteObserver,
  inviteStudent,
  inviteSupervisor,
  sendAgain,
  withdrawInvitation,
  withdrawSupervisor,
} from "./invite"
import { countInvitations, listMyInvitations } from "./my-invitations"
import { readTeam } from "./read-team"
import { createWorld, EFUA, LECTURER, NOW, type People } from "./testing"

const world = createWorld()

const { database, ctx } = world

const HERE = "This person is on the project or invited already."

const STUDENT =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const CLOSED = "This invitation is no longer open."

const FULL = "Academy Free allows 4 students in a team."

const YAW = { name: "Yaw Frimpong", email: "analysis.eng@university.example" }

const TOMORROW = new Date("2026-12-11T00:00:00Z")

let who: People

let id: string

beforeEach(async () => {
  who = await world.setUp()
  id = await world.start(who.kwaku, who.workspace)
})

afterAll(async () => {
  await database.pool.end()
})

const student = (input: Partial<StudentInvite> = {}, now = NOW) =>
  inviteStudent({
    ctx: ctx(who.kwaku),
    input: { projectId: id, ...YAW, roles: ["AN"], ...input },
    now,
  })

const observer = (input: Partial<ObserverInvite> = {}) =>
  inviteObserver({
    ctx: ctx(who.kwaku),
    input: {
      projectId: id,
      name: "Prof. Akua Sarpong",
      email: "department.contact@university.example",
      kind: "observer",
      ...input,
    },
    now: NOW,
  })

const decline = async (personId: string) =>
  declineInvitation({
    ctx: ctx(personId),
    input: {
      invitationId: (
        await world.invitationOf(id, (await world.emailOf(personId)).email)
      ).id,
    },
    now: NOW,
  })

const invitations = () => database.select().from(projectInvitations)

const membersOf = async () =>
  (
    await database
      .select({ personId: workspaceMembers.personId })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, who.workspace))
  ).map(({ personId }) => personId)

describe("inviting a student", () => {
  it("tells one with an account in the bell and by email, and leads to Invitations", async () => {
    await student()

    expect(await world.bellOf(who.yaw)).toEqual([
      {
        kind: "project_invited",
        title: "Kwaku Boateng invites you to Peeler",
        text: "As a student",
        path: "/invitations",
      },
    ])
    expect(world.sent()).toEqual([
      [YAW.email, "Kwaku Boateng invites you to Peeler"],
    ])
    expect(world.transport().sent[0]!.text).toMatch(/\/invitations$/)
    expect((await world.accessLines(id)).at(-1)).toMatchObject({
      action: "invited",
      email: YAW.email,
      roles: ["AN"],
    })
  })

  it("sends anyone else to sign up, as what they are invited as", async () => {
    await student({ name: "New Student", email: "New@x.example" })
    await observer({ name: "New Reader", email: "reader@x.example" })
    await world.inviteLecturer(id, who.kwaku, EFUA)

    const links = world
      .transport()
      .sent.filter(({ subject }) => subject.includes("invites you"))
      .map(({ to, text }) => [to, text.split(" ").at(-1)])

    expect(links).toEqual([
      ["new@x.example", expect.stringMatching(/\/sign-up\?as=student$/)],
      ["reader@x.example", expect.stringMatching(/\/sign-up\?as=lecturer$/)],
      [EFUA.email, expect.stringMatching(/\/sign-up\?as=lecturer$/)],
    ])
  })

  it.each<[Partial<StudentInvite>, string]>([
    [{ name: "Ya" }, "Enter their full name."],
    [{ email: "yaw" }, "Enter a full email address."],
    [{ roles: [] }, "Choose at least one role."],
  ])("refuses %o", async (input, message) => {
    await expect(student(input)).rejects.toMatchObject({ message })
    expect(await invitations()).toEqual([])
  })

  it("refuses someone on the project or invited, whatever the spelling", async () => {
    await student()
    await world.join(id, who.kwaku, who.esi)

    for (const email of [
      "Analysis.Eng@university.example",
      "analysis.eng+2@university.example",
      "design.lead@university.example",
      "student.lead@university.example",
    ]) {
      await expect(student({ email })).rejects.toMatchObject({ message: HERE })
      await expect(observer({ email })).rejects.toMatchObject({ message: HERE })
    }
  })

  it("refuses the supervisor's email", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await expect(student({ email: LECTURER.email })).rejects.toMatchObject({
      message:
        "This is the supervisor's email. A supervisor cannot be a student on the team.",
    })
  })

  it("is the leader's", async () => {
    await world.join(id, who.kwaku, who.esi)
    await expect(
      inviteStudent({
        ctx: ctx(who.esi),
        input: { projectId: id, ...YAW, roles: ["AN"] },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  describe("up to the plan's number of students", () => {
    it("allows a fourth and refuses a fifth, counting those invited", async () => {
      await world.join(id, who.kwaku, who.esi, ["DE", "TE"])
      await world.join(id, who.kwaku, who.abena)

      // Three accepted, one of them with two roles, and none pending.
      await student()

      // Three accepted and one pending.
      await expect(student({ email: "fifth@x.example" })).rejects.toMatchObject(
        { code: "LIMIT_EXCEEDED", message: FULL }
      )

      // An observer is no student.
      await observer()
    })

    it("has none on Capstone Pro", async () => {
      await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

      for (const personId of [who.esi, who.abena, who.yaw, who.kofi]) {
        await world.join(id, who.kwaku, personId)
      }

      await world.join(
        id,
        who.kwaku,
        await world.addPerson("Sixth One", "sixth@x.example", "student")
      )
      await student({ email: "seventh@x.example" })
      await student({ email: "eighth@x.example" })
      await student({ email: "ninth@x.example" })
    })

    it("is checked again on accepting, without their own invitation", async () => {
      await world.join(id, who.kwaku, who.esi)
      await world.join(id, who.kwaku, who.abena)
      await student()
      await world.setWorkspace(who.workspace, {
        ownLimits: { studentsInTeam: 3 },
      })

      await expect(world.accept(id, who.yaw)).rejects.toMatchObject({
        message: "This workspace allows 3 students in a team.",
      })
      await world.setWorkspace(who.workspace, { ownLimits: {} })
      await world.accept(id, who.yaw)
      expect(await world.rolesOf(id, who.yaw)).toEqual(["AN"])
    })
  })
})

describe("how often an invitation goes out", () => {
  const again = async (now: Date) =>
    sendAgain({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        invitationId: (await world.invitationOf(id, YAW.email)).id,
      },
      now,
    })

  it("once a day for each", async () => {
    await student()
    await expect(again(new Date("2026-12-10T23:59:00Z"))).rejects.toMatchObject(
      { message: "This was sent today already." }
    )
    await again(TOMORROW)
    await expect(again(TOMORROW)).rejects.toMatchObject({
      message: "This was sent today already.",
    })
    expect(world.sent()).toHaveLength(2)
  })

  it("at most 20 a day for a person, sent again or withdrawn included", async () => {
    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })
    await student()

    for (let index = 0; index < 19; index += 1) {
      await student({ email: `student${index}@x.example` }, TOMORROW)
    }

    await withdrawInvitation({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        invitationId: (await world.invitationOf(id, "student0@x.example")).id,
      },
      now: TOMORROW,
    })
    await again(TOMORROW)

    const message = "You have sent 20 invitations today. Try again tomorrow."

    await expect(
      student({ email: "last@x.example" }, TOMORROW)
    ).rejects.toMatchObject({ code: "LIMIT_EXCEEDED", message })
    await expect(
      inviteSupervisor({
        ctx: ctx(who.kwaku),
        input: { projectId: id, ...EFUA },
        now: TOMORROW,
      })
    ).rejects.toMatchObject({ message })
    // The supervisor's request is not saved either.
    expect(await world.requestsOf(id)).toEqual([])

    await student({ email: "last@x.example" }, new Date("2026-12-12T00:00:00Z"))
  })
})

describe("inviting a supervisor", () => {
  it("saves the invitation and the request together, and tells both", async () => {
    await world.inviteLecturer(id, who.kwaku, EFUA)

    expect(await world.requestsOf(id)).toMatchObject([
      {
        status: "waiting",
        waitsFor: "contact",
        teamKind: "university_course",
        groupId: who.mechanical,
        supervisorEmail: EFUA.email,
      },
    ])
    expect(await world.invitationOf(id, EFUA.email)).toMatchObject({
      kind: "supervisor",
      title: "Senior Lecturer",
      status: "pending",
    })
    expect(world.sent()).toEqual([
      [
        "department.contact@university.example",
        "Confirm a supervisor for Peeler",
      ],
      [EFUA.email, "Kwaku Boateng invites you to Peeler"],
    ])
  })

  it("saves neither and sends nothing when it fails halfway", async () => {
    // The request is saved first, then the invitation breaks a database rule.
    await database.pool.query(
      "ALTER TABLE project_invitations ADD CONSTRAINT fails CHECK (kind <> 'supervisor')"
    )

    try {
      await expect(
        world.inviteLecturer(id, who.kwaku, EFUA)
      ).rejects.toBeDefined()
    } finally {
      await database.pool.query(
        "ALTER TABLE project_invitations DROP CONSTRAINT fails"
      )
    }

    expect(await world.requestsOf(id)).toEqual([])
    expect(await invitations()).toEqual([])
    expect(await database.select().from(emailLog)).toEqual([])
    expect(world.sent()).toEqual([])
    expect(await world.bellOf(who.akua)).toEqual([])
  })

  it("keeps both when an email cannot be sent", async () => {
    world.transport().send = async () => {
      throw new Error("The provider is down")
    }

    await world.inviteLecturer(id, who.kwaku, EFUA)

    expect(await world.requestsOf(id)).toHaveLength(1)
    expect(await invitations()).toHaveLength(1)
  })

  it("allows someone new, and refuses anyone who matches a student", async () => {
    await expect(
      inviteSupervisor({
        ctx: ctx(who.kwaku),
        input: { projectId: id, ...LECTURER, title: "" },
      })
    ).rejects.toMatchObject({ message: "Enter their title." })

    await student({ email: "new.person@university.example" })

    for (const email of [
      // Invited, with no account.
      "new.person@university.example",
      // On no team at all.
      "association.contact@university.example",
    ]) {
      await expect(
        world.inviteLecturer(id, who.kwaku, { ...EFUA, email })
      ).rejects.toMatchObject({ message: STUDENT })
    }

    await world.inviteLecturer(id, who.kwaku)
    expect(await world.requestsOf(id)).toMatchObject([{ status: "confirmed" }])
  })

  it("puts another in the place of the one before", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await world.accept(id, who.lecturer)
    await world.propose(id, who.kwaku)
    await world.quiet()
    await world.inviteLecturer(id, who.kwaku, EFUA)

    expect(await world.rolesOf(id, who.lecturer)).toEqual([])
    expect((await world.openCalendar(id))!.status).toBe("draft")
    expect(await world.bellOf(who.lecturer)).toMatchObject([
      { title: "You no longer supervise Peeler", path: "/" },
    ])
    // Asked at the same moment here, so by status.
    expect(
      (await world.requestsOf(id)).map(({ status }) => status).toSorted()
    ).toEqual(["waiting", "withdrawn"])

    // One who had not answered: the invitation ends.
    await world.inviteLecturer(id, who.kwaku)
    expect((await world.invitationOf(id, EFUA.email)).status).toBe("withdrawn")
    expect(await countRequests({ ctx: ctx(who.akua) })).toBe(0)
  })

  it("is possible until the project was first ready, and not after", async () => {
    const fixed =
      "The first phase is open, so the supervisor cannot be changed here."

    const withdraw = () =>
      withdrawSupervisor({ ctx: ctx(who.kwaku), input: { projectId: id } })

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await withdraw()
    await expect(withdraw()).rejects.toMatchObject({ message: CLOSED })

    await world.makeReady(id, who.kwaku, who.lecturer)
    await expect(withdraw()).rejects.toMatchObject({ message: fixed })
    await expect(
      world.inviteLecturer(id, who.kwaku, EFUA)
    ).rejects.toMatchObject({ message: fixed })

    // A change of route empties when it was ready, not that it ever was.
    await database.pool.query("UPDATE project_details SET ready_at = NULL")
    await expect(
      world.inviteLecturer(id, who.kwaku, EFUA)
    ).rejects.toMatchObject({ message: fixed })

    // Nobody asked any more, as after a refusal.
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Unknown" })
      .where(eq(supervisorRequests.status, "confirmed"))
    await database.pool.query(
      "DELETE FROM person_project_roles WHERE role = 'SUP'"
    )
    await world.inviteLecturer(id, who.kwaku, EFUA)
  })
})

describe("inviting an observer", () => {
  it("offers a mentor only to a student association", async () => {
    await expect(observer({ kind: "mentor" })).rejects.toMatchObject({
      message: "Choose the kind.",
    })
    await observer()
    expect(await invitations()).toMatchObject([{ kind: "observer" }])
  })
})

describe("the invitations that wait for a person", () => {
  it("are only their own, by their confirmed email in any case", async () => {
    await student()
    await database
      .update(people)
      .set({ email: "Analysis.Eng@University.example" })
      .where(eq(people.id, who.yaw))

    expect(await listMyInvitations(ctx(who.yaw))).toMatchObject([
      {
        project: {
          title: "Peeler",
          code: "IGA-2026-001",
          route: "Product design",
        },
        invitedBy: "Kwaku Boateng",
        kind: "student",
      },
    ])
    expect(await listMyInvitations(ctx(who.esi))).toEqual([])

    const { id: invitationId } = await world.invitationOf(id, YAW.email)

    for (const answer of [acceptInvitation, declineInvitation]) {
      await expect(
        answer({ ctx: ctx(who.esi), input: { invitationId } })
      ).rejects.toMatchObject({ message: CLOSED })
    }

    await database
      .update(people)
      .set({ emailVerified: false })
      .where(eq(people.id, who.yaw))
    expect(await countInvitations(database, who.yaw)).toBe(0)
    await expect(
      acceptInvitation({ ctx: ctx(who.yaw), input: { invitationId } })
    ).rejects.toMatchObject({ message: CLOSED })
  })
})

describe("answering", () => {
  it("a student gets their roles and joins the workspace, and the leader is told", async () => {
    await student({ roles: ["AN", "TE"] })
    await world.quiet()
    await world.accept(id, who.yaw)

    expect(await world.rolesOf(id, who.yaw)).toEqual(["AN", "TE"])
    expect(await membersOf()).toContain(who.yaw)
    expect(await world.bellOf(who.kwaku)).toEqual([
      {
        kind: "invitation_answered",
        title: "Yaw Frimpong accepted your invitation to Peeler",
        text: null,
        path: `/projects/${id}/team`,
      },
    ])
    expect(await world.bellOf(who.yaw)).toEqual([])
    expect(world.sent()).toEqual([])
    expect((await world.accessLines(id)).at(-1)).toMatchObject({
      action: "invite_accepted",
      actorId: who.yaw,
      roles: ["AN", "TE"],
    })
  })

  it("a lecturer's account cannot accept as a student", async () => {
    await student(await world.emailOf(who.akua))
    await expect(world.accept(id, who.akua)).rejects.toMatchObject({
      message:
        "This account is a lecturer's. Ask the leader to invite your student email.",
    })
    expect(await world.rolesOf(id, who.akua)).toEqual([])
    expect((await invitations())[0]!.status).toBe("pending")
  })

  it("a supervisor gets SUP and no workspace, and only reads until confirmed", async () => {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)

    expect(await world.rolesOf(id, efua)).toEqual(["SUP"])
    expect(await membersOf()).not.toContain(efua)

    const { may } = await readTeam({ ctx: ctx(efua), input: { projectId: id } })

    expect(Object.values(may)).toEqual([false, false, false, false, false])
  })

  it("a supervisor who matches a student is refused, and nothing is accepted", async () => {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, efua))

    await expect(world.accept(id, efua)).rejects.toMatchObject({
      message: STUDENT,
    })
    expect(await world.rolesOf(id, efua)).toEqual([])
    expect((await world.invitationOf(id, EFUA.email)).status).toBe("pending")
  })

  it("the supervisor is checked again when a student joins", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await world.accept(id, who.lecturer)
    await student()

    // The new student gave the lecturer's phone.
    await database.pool.query(
      "UPDATE person_profiles SET phone = (SELECT phone FROM person_profiles WHERE person_id = $1) WHERE person_id = $2",
      [who.lecturer, who.yaw]
    )
    await world.accept(id, who.yaw)

    expect(await world.requestsOf(id)).toMatchObject([
      { status: "refused", reason: STUDENT },
    ])
    expect(await world.rolesOf(id, who.lecturer)).toEqual([])
  })

  it("an observer reads, and does not join the workspace; a student may observe", async () => {
    await observer(await world.emailOf(who.esi))
    await world.accept(id, who.esi)

    expect(await world.rolesOf(id, who.esi)).toEqual(["Observer"])
    expect(await membersOf()).not.toContain(who.esi)
  })

  it("a supervisor who declines ends their request, and the leader gets an email too", async () => {
    await world.inviteLecturer(id, who.kwaku)
    await world.quiet()
    await decline(who.lecturer)

    const title = `${LECTURER.name} declined your invitation to Peeler`

    expect(await world.requestsOf(id)).toMatchObject([{ status: "withdrawn" }])
    expect((await world.invitationOf(id, LECTURER.email)).status).toBe(
      "declined"
    )
    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { kind: "invitation_answered", title },
    ])
    expect(world.sent()).toEqual([["student.lead@university.example", title]])
    expect(await world.bellOf(who.lecturer)).toEqual([])
  })

  it("a student who declines is told of in the bell alone", async () => {
    await student()
    await world.quiet()
    await decline(who.yaw)

    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { title: "Yaw Frimpong declined your invitation to Peeler" },
    ])
    expect(world.sent()).toEqual([])

    const { students } = await readTeam({
      ctx: ctx(who.kwaku),
      input: { projectId: id },
    })

    expect(students[1]).toMatchObject({ name: YAW.name, status: "declined" })
    // Invited again, even at the same moment, the old answer is gone.
    await student()

    const again = await readTeam({
      ctx: ctx(who.kwaku),
      input: { projectId: id },
    })

    expect(again.students).toHaveLength(2)
    expect(again.students[1]!.status).toBe("pending")
  })

  it("of two answers at once, saves one", async () => {
    await student()

    const results = await Promise.allSettled([
      world.accept(id, who.yaw),
      decline(who.yaw),
    ])

    expect(results.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { message: CLOSED },
    })
  })

  it("is refused once it was withdrawn", async () => {
    await student()

    const { id: invitationId } = await world.invitationOf(id, YAW.email)

    const withdraw = () =>
      withdrawInvitation({
        ctx: ctx(who.kwaku),
        input: { projectId: id, invitationId },
      })

    await withdraw()
    await expect(withdraw()).rejects.toMatchObject({ message: CLOSED })
    await expect(
      acceptInvitation({ ctx: ctx(who.yaw), input: { invitationId } })
    ).rejects.toMatchObject({ message: CLOSED })
  })
})

describe("when a request is refused", () => {
  it("ends the supervisor's place, tells them, and the leader sees why", async () => {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)
    await world.quiet()

    const [request] = await world.requestsOf(id)

    await decideRequest({
      ctx: ctx(who.akua),
      input: { requestId: request!.id, decision: "refuse", reason: "Unknown" },
    })

    expect(await world.rolesOf(id, efua)).toEqual([])
    expect(await world.bellOf(efua)).toMatchObject([
      { title: "You no longer supervise Peeler" },
    ])
    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { text: "Unknown", path: `/projects/${id}/team` },
    ])
    expect((await world.accessLines(id)).at(-1)).toMatchObject({
      action: "roles_removed",
      roles: ["SUP"],
    })

    const { supervisor, may } = await readTeam({
      ctx: ctx(who.kwaku),
      input: { projectId: id },
    })

    expect(supervisor).toMatchObject({
      name: EFUA.name,
      confirmation: { status: "refused", reason: "Unknown" },
    })
    expect(may.changeSupervisor).toBe(true)
  })
})

describe("what each person sees of the team", () => {
  it("names and roles for everyone, emails for the team, the phone for two", async () => {
    await world.join(id, who.kwaku, who.esi)
    // First: whom a contact on the team listed waits for another contact.
    await inviteSupervisor({
      ctx: ctx(who.kwaku),
      input: { projectId: id, ...LECTURER, phone: "+233 50 123 4567" },
      now: NOW,
    })
    await world.accept(id, who.lecturer)
    await observer()
    await world.accept(id, who.akua)
    await student()

    const seen = (actor: string) =>
      readTeam({ ctx: ctx(actor), input: { projectId: id } })

    const leader = await seen(who.kwaku)

    expect(leader.students.map(({ name, status }) => [name, status])).toEqual([
      ["Kwaku Boateng", "accepted"],
      ["Esi Mansah", "accepted"],
      ["Yaw Frimpong", "pending"],
    ])
    expect(leader.supervisor).toMatchObject({
      title: LECTURER.title,
      phone: "+233501234567",
      invite: { status: "accepted" },
      confirmation: { status: "confirmed" },
    })
    expect(leader.may).toEqual({
      changeTeam: true,
      inviteCoSupervisor: false,
      changeSupervisor: true,
      nameLeader: false,
      leave: false,
    })

    const supervisor = await seen(who.lecturer)

    expect(supervisor.supervisor!.phone).toBe("+233501234567")
    expect(supervisor.may).toMatchObject({ nameLeader: true, leave: false })

    const member = await seen(who.esi)

    expect(member.students[2]!.email).toBe(YAW.email)
    expect(member.supervisor!.phone).toBeUndefined()
    expect(member.may).toMatchObject({ changeTeam: false, leave: true })

    const reader = await seen(who.akua)

    expect(JSON.stringify(reader)).not.toContain("@")
    expect(JSON.stringify(reader)).not.toContain("+233")
    expect(reader.students[1]).toMatchObject({
      name: "Esi Mansah",
      roles: ["DE"],
    })
    expect(reader.may).toEqual({
      changeTeam: false,
      inviteCoSupervisor: false,
      changeSupervisor: false,
      nameLeader: false,
      leave: true,
    })
  })
})

describe("changing roles", () => {
  const roles = (personId: string, given: ("DE" | "AN" | "CA" | "TE")[]) =>
    changeRoles({
      ctx: ctx(who.kwaku),
      input: { projectId: id, personId, roles: given },
    })

  it("gives a student others, tells them, and logs what was added and removed", async () => {
    await world.join(id, who.kwaku, who.esi)
    await world.quiet()
    await roles(who.esi, ["CA", "TE"])

    expect(await world.rolesOf(id, who.esi)).toEqual(["CA", "TE"])
    expect(await world.bellOf(who.esi)).toMatchObject([
      {
        kind: "roles_changed",
        title: "Your roles on Peeler changed",
        text: "CAD & Drafting Specialist, Prototype & Test Engineer",
      },
    ])
    expect((await world.accessLines(id)).slice(-2)).toMatchObject([
      { action: "roles_added", roles: ["CA", "TE"] },
      { action: "roles_removed", roles: ["DE"] },
    ])
    await expect(roles(who.esi, [])).rejects.toMatchObject({
      message: "Choose at least one role.",
    })
  })

  it("keeps the leader the leader, with or without others", async () => {
    await roles(who.kwaku, ["TE"])
    expect(await world.rolesOf(id, who.kwaku)).toEqual(["PL", "TE"])
    await roles(who.kwaku, [])
    expect(await world.rolesOf(id, who.kwaku)).toEqual(["PL"])
    expect(await world.bellOf(who.kwaku)).toEqual([])
  })

  it("is for students on the project only", async () => {
    await observer()
    await world.accept(id, who.akua)

    for (const personId of [who.akua, who.esi, "nobody"]) {
      await expect(roles(personId, ["DE"])).rejects.toMatchObject({
        code: "NOT_FOUND",
      })
    }
  })
})

describe("leaving the team", () => {
  const removeFrom = (projectId: string, personId: string) =>
    removePerson({ ctx: ctx(who.kwaku), input: { projectId, personId } })

  const remove = (personId: string) => removeFrom(id, personId)

  const leave = (personId: string) =>
    leaveProject({ ctx: ctx(personId), input: { projectId: id } })

  it("takes a removed student out of the workspace too, and tells them", async () => {
    await world.join(id, who.kwaku, who.esi, ["DE", "CA"])
    await world.quiet()
    await remove(who.esi)

    expect(await world.rolesOf(id, who.esi)).toEqual([])
    expect(await membersOf()).toEqual([who.kwaku])
    expect(await world.bellOf(who.esi)).toMatchObject([
      { title: "You are no longer on Peeler", path: "/" },
    ])
    expect(
      await database
        .select()
        .from(workspaceLog)
        .where(eq(workspaceLog.action, "member_removed"))
    ).toMatchObject([
      {
        personId: who.esi,
        actorId: who.kwaku,
        oldValue: { role: "member" },
      },
    ])
    expect((await world.accessLines(id)).at(-1)).toMatchObject({
      action: "roles_removed",
      roles: ["DE", "CA"],
    })
  })

  it("keeps someone in the workspace who is on another project of it", async () => {
    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

    const other = await world.start(who.kwaku, who.workspace)

    await world.join(id, who.kwaku, who.esi)
    await world.join(other, who.kwaku, who.esi)
    await leave(who.esi)

    expect(await membersOf()).toContain(who.esi)
    expect(await world.rolesOf(other, who.esi)).toEqual(["DE"])
  })

  describe("two projects of a workspace at the same moment", () => {
    let other: string

    beforeEach(async () => {
      await world.setWorkspace(who.workspace, { plan: "capstone_pro" })
      other = await world.start(who.kwaku, who.workspace)
      await world.join(id, who.kwaku, who.esi)
    })

    // Runs `first`, starts `second` before that is saved, and then saves it.
    async function overlap(
      first: (ctx: ActionContext) => Promise<void>,
      second: () => Promise<void>
    ) {
      let later = Promise.resolve()

      await database.transaction(async (transaction) => {
        await first({ ...ctx(who.esi), database: transaction })
        later = second()
        // Long enough for it to reach what the first one holds.
        await new Promise((done) => setTimeout(done, 300))
      })
      await later
    }

    it("takes them out once both are saved", async () => {
      await world.join(other, who.kwaku, who.esi)
      await overlap(
        (inside) => leaveProject({ ctx: inside, input: { projectId: id } }),
        () => removeFrom(other, who.esi)
      )

      expect(await world.rolesOf(other, who.esi)).toEqual([])
      expect(await membersOf()).toEqual([who.kwaku])
    })

    it("keeps them in when they join one as they leave the other", async () => {
      await inviteStudent({
        ctx: ctx(who.kwaku),
        input: {
          projectId: other,
          ...(await world.emailOf(who.esi)),
          roles: ["CA"],
        },
        now: NOW,
      })
      await overlap(
        (inside) => leaveProject({ ctx: inside, input: { projectId: id } }),
        async () => {
          await world.accept(other, who.esi)
        }
      )

      expect(await world.rolesOf(other, who.esi)).toEqual(["CA"])
      expect(await membersOf()).toContain(who.esi)
    })

    it("keeps them in when they leave one as they join the other", async () => {
      await overlap(
        // As accepting does, held before it is saved.
        async (inside) => {
          await addWorkspaceMember({
            ctx: inside,
            input: { workspaceId: who.workspace, personId: who.esi },
          })
          await inside.database
            .insert(personProjectRoles)
            .values({ projectId: other, personId: who.esi, role: "CA" })
        },
        () => leave(who.esi)
      )

      expect(await membersOf()).toContain(who.esi)
    })
  })

  it("lets a student and an observer leave, and not the leader or the supervisor", async () => {
    await world.join(id, who.kwaku, who.esi)
    await observer()
    await world.accept(id, who.akua)
    await world.inviteLecturer(id, who.kwaku)
    await world.accept(id, who.lecturer)
    await world.quiet()

    await leave(who.esi)
    await leave(who.akua)
    expect(await world.bellOf(who.esi)).toEqual([])

    for (const act of [
      () => leave(who.kwaku),
      () => leave(who.lecturer),
      () => remove(who.kwaku),
      () => remove(who.lecturer),
    ]) {
      await expect(act()).rejects.toMatchObject({
        message:
          "The Project Lead and the supervisor cannot leave the project.",
      })
    }
  })
})

describe("naming a new leader", () => {
  const name = (input: Partial<LeaderFields> = {}, actor = who.lecturer) =>
    nameLeader({
      ctx: ctx(actor),
      input: {
        projectId: id,
        leaderId: who.esi,
        leaves: "yes",
        roles: [],
        ...input,
      },
    })

  const leaders = async () =>
    (
      await database.pool.query(
        "SELECT person_id FROM person_project_roles WHERE project_id = $1 AND role = 'PL'",
        [id]
      )
    ).rows.map((row: { person_id: string }) => row.person_id)

  beforeEach(async () => {
    await world.join(id, who.kwaku, who.esi)
    await world.join(id, who.kwaku, who.abena)
    await world.inviteLecturer(id, who.kwaku)
    await world.accept(id, who.lecturer)
    await world.quiet()
  })

  it("leaves one leader and takes the old one off, but not out of a workspace they own", async () => {
    // Signed as the leader: it holds the person, not the role.
    const signature = { signedBy: who.kwaku, signedAt: NOW.toISOString() }

    await database.insert(auditLog).values({
      projectId: id,
      actorId: who.kwaku,
      action: "updated",
      field: "signature",
      newValue: signature,
    })
    await name()

    expect(await leaders()).toEqual([who.esi])
    expect(await world.rolesOf(id, who.esi)).toEqual(["PL", "DE"])
    expect(await world.rolesOf(id, who.kwaku)).toEqual([])
    expect(await membersOf()).toContain(who.kwaku)
    expect((await world.detailsOf(id)).workspaceId).toBe(who.workspace)

    const title = "Esi Mansah now leads Peeler"

    expect(await world.bellOf(who.esi)).toMatchObject([{ title }])
    expect(await world.bellOf(who.abena)).toMatchObject([{ title }])
    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { title: "You are no longer on Peeler" },
    ])
    expect(await world.bellOf(who.lecturer)).toEqual([])
    expect(
      await database
        .select({ value: auditLog.newValue })
        .from(auditLog)
        .where(and(eq(auditLog.field, "signature")))
    ).toEqual([{ value: signature }])
    // The person stays, so the signature still has a name.
    expect(await world.emailOf(who.kwaku)).toMatchObject({
      name: "Kwaku Boateng",
    })
  })

  it("keeps the old one on the team with the roles ticked", async () => {
    await expect(name({ leaves: "no" })).rejects.toMatchObject({
      message: "Choose at least one role.",
    })
    await name({ leaves: "no", roles: ["TE", "AN"] })

    expect(await leaders()).toEqual([who.esi])
    expect(await world.rolesOf(id, who.kwaku)).toEqual(["AN", "TE"])
    expect(await world.bellOf(who.kwaku)).toMatchObject([
      { title: "Esi Mansah now leads Peeler" },
    ])
  })

  it("is for the confirmed supervisor only", async () => {
    const message = "Only the confirmed supervisor can name a new leader."

    for (const actor of [who.kwaku, who.esi]) {
      await expect(name({}, actor)).rejects.toMatchObject({ message })
    }

    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    await world.inviteLecturer(id, who.kwaku, EFUA)
    await world.accept(id, efua)
    await expect(name({}, efua)).rejects.toMatchObject({ message })
    expect(await leaders()).toEqual([who.kwaku])
  })

  it("takes another accepted student only", async () => {
    await observer()
    await world.accept(id, who.akua)

    for (const leaderId of [who.kwaku, who.akua, who.yaw, who.lecturer, ""]) {
      await expect(name({ leaderId })).rejects.toMatchObject({
        message: "Choose the new leader.",
      })
    }
  })

  it("of two named at once, leaves one leader", async () => {
    const results = await Promise.allSettled([
      name(),
      name({ leaderId: who.abena }),
    ])

    // The one saved last leads.
    expect(results.some(({ status }) => status === "fulfilled")).toBe(true)

    const [leader, ...others] = await leaders()

    expect(others).toEqual([])
    expect([who.esi, who.abena]).toContain(leader)
  })
})
