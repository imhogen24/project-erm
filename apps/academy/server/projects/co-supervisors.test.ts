import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  people,
  personProfiles,
  personProjectRoles,
} from "@/db/schema"
import { setUpAccount } from "@/server/accounts/set-up-account"
import { setUpOf } from "@/server/accounts/set-up-of"
import { STUDENT_MESSAGE } from "@/server/supervisors/supervisor-errors"
import { listWorkspacesOf } from "@/server/workspaces/list-workspaces-of"

import { leaveProject, removePerson } from "./change-people"
import {
  inviteCoSupervisor,
  inviteObserver,
  inviteStudent,
  sendAgain,
  withdrawInvitation,
} from "./invite"
import { listMyInvitations } from "./my-invitations"
import { finishProject } from "./finish-project"
import { observersAndHelpersOn } from "./project-people"
import { readTeam } from "./read-team"
import { createWorld, EFUA, LECTURER, NOW, type People } from "./testing"
import { changeProject } from "./with-project"

const NOT_ON_PLAN = "Academy Free does not include more than one supervisor."

const world = createWorld()

const { database, ctx } = world

let who: People

let id: string

let efua: string

const setUp = world.once(async () => {
  const found = await world.setUp()

  await world.setWorkspace(found.workspace, { plan: "capstone_pro" })

  return {
    who: found,
    id: await world.start(found.kwaku, found.workspace),
    efua: await world.addPerson(EFUA.name, EFUA.email, "lecturer"),
  }
})

beforeEach(async () => {
  ;({ who, id, efua } = await setUp())
})

afterAll(async () => {
  await database.pool.end()
})

const invite = (fields: Partial<typeof EFUA> = {}, actor: string = who.kwaku) =>
  inviteCoSupervisor({
    ctx: ctx(actor),
    input: { projectId: id, ...EFUA, ...fields },
    now: NOW,
  })

const team = (actor: string) =>
  readTeam({ ctx: ctx(actor), input: { projectId: id }, now: NOW })

const endPlan = () =>
  world.setWorkspace(who.workspace, { planEndsOn: "2026-01-01" })

const joined = async () => {
  await invite()
  await world.accept(id, efua)
}

describe("inviting a co-supervisor", () => {
  it("gives the role, no workspace and no confirmation, and names it in the bell and the email", async () => {
    await world.quiet()
    await invite()

    expect(await world.bellOf(efua)).toMatchObject([
      {
        title: "Kwaku Boateng invites you to Peeler",
        text: "As a co-supervisor",
      },
    ])
    expect(world.transport().sent[0]!.html).toContain("a co-supervisor")

    await world.accept(id, efua)

    expect(await world.rolesOf(id, efua)).toEqual(["CoSupervisor"])
    expect(await listWorkspacesOf({ ctx: ctx(efua) })).toEqual([])
    expect(await world.requestsOf(id)).toEqual([])
    expect((await team(who.kwaku)).supervisor).toBeUndefined()
  })

  it("is only for the leader of an active project", async () => {
    await world.join(id, who.kwaku, who.esi)
    await expect(invite({}, who.esi)).rejects.toMatchObject({
      code: "FORBIDDEN",
    })
    await database.pool.query("UPDATE projects SET status = 'closed'")
    await expect(invite()).rejects.toMatchObject({ code: "INVALID_STATE" })
  })

  it("asks for each field in words", async () => {
    await expect(invite({ title: " " })).rejects.toMatchObject({
      message: "Enter their title.",
    })
    await expect(invite({ name: "" })).rejects.toMatchObject({
      message: "Enter their full name.",
    })
    await expect(invite({ email: "efua" })).rejects.toBeDefined()
  })

  it("refuses a student, invited, on the team or on none", async () => {
    await inviteStudent({
      ctx: ctx(who.kwaku),
      input: {
        projectId: id,
        name: "New Person",
        email: "new.person@university.example",
        roles: ["DE"],
      },
      now: NOW,
    })

    for (const email of [
      "new.person@university.example",
      "design.lead@university.example",
    ]) {
      await expect(invite({ email })).rejects.toMatchObject({
        message: STUDENT_MESSAGE,
      })
    }
  })

  it("refuses whoever is on the project or invited already, and a co-supervisor as any other", async () => {
    const already = async (change: Promise<unknown>) =>
      expect(change).rejects.toMatchObject({
        message: "This person is on the project or invited already.",
      })

    await invite()
    await already(invite())
    await world.accept(id, efua)
    await already(invite())
    await already(
      inviteObserver({
        ctx: ctx(who.kwaku),
        input: {
          projectId: id,
          name: EFUA.name,
          email: EFUA.email,
          kind: "observer",
        },
        now: NOW,
      })
    )
    // Not the lead supervisor either, until the leader removed them.
    await already(world.inviteLecturer(id, who.kwaku, EFUA))
    await removePerson({
      ctx: ctx(who.kwaku),
      input: { projectId: id, personId: efua },
    })
    await world.inviteLecturer(id, who.kwaku, EFUA)
  })

  it("has no limit on how many", async () => {
    for (const number of [1, 2, 3]) {
      await invite({ email: `lecturer.${number}@university.example` })
    }

    expect((await team(who.kwaku)).coSupervisors).toHaveLength(3)
  })
})

describe("accepting", () => {
  it("is refused to somebody who became a student since, by their account, phone or email", async () => {
    await invite()
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, efua))
    await expect(world.accept(id, efua)).rejects.toMatchObject({
      message: STUDENT_MESSAGE,
    })

    // A lecturer again, whose phone is a student's.
    await database
      .update(personProfiles)
      .set({ persona: "lecturer", phone: "+233249999999" })
      .where(eq(personProfiles.personId, efua))
    await database
      .update(personProfiles)
      .set({ phone: "+233249999999" })
      .where(eq(personProfiles.personId, who.yaw))
    await expect(world.accept(id, efua)).rejects.toMatchObject({
      message: STUDENT_MESSAGE,
    })
    await database
      .update(personProfiles)
      .set({ phone: "+233248888888" })
      .where(eq(personProfiles.personId, who.yaw))

    // Another account of the same inbox is a student's.
    await database
      .update(people)
      .set({ email: "Efua.Quaye+study@university.example" })
      .where(eq(people.id, who.yaw))
    await expect(world.accept(id, efua)).rejects.toMatchObject({
      message: STUDENT_MESSAGE,
    })
    expect(await world.rolesOf(id, efua)).toEqual([])
  })
})

describe("the plan", () => {
  it("is needed to invite", async () => {
    await world.setWorkspace(who.workspace, { plan: "academy_free" })
    await expect(invite()).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      message: NOT_ON_PLAN,
    })
    expect((await team(who.kwaku)).may.inviteCoSupervisor).toBe(false)
  })

  it("once it ended, refuses a new and a waiting invitation, and keeps whoever accepted", async () => {
    await joined()
    await invite({ email: "third@university.example", name: "Dr. Third One" })

    const third = await world.addPerson(
      "Dr. Third One",
      "third@university.example",
      "lecturer"
    )

    await endPlan()

    await expect(
      invite({ email: "fourth@university.example" })
    ).rejects.toMatchObject({ message: NOT_ON_PLAN })
    await expect(world.accept(id, third)).rejects.toMatchObject({
      message: NOT_ON_PLAN,
    })

    const waiting = await world.invitationOf(id, "third@university.example")

    const again = {
      ctx: ctx(who.kwaku),
      input: { projectId: id, invitationId: waiting.id },
      now: new Date(NOW.getTime() + 2 * 86_400_000),
    }

    await expect(sendAgain(again)).rejects.toMatchObject({
      message: NOT_ON_PLAN,
    })

    const { coSupervisors, may } = await team(who.kwaku)

    expect(coSupervisors).toHaveLength(2)
    expect(may).toMatchObject({ inviteCoSupervisor: false, changeTeam: true })
    expect(await world.rolesOf(id, efua)).toEqual(["CoSupervisor"])

    await withdrawInvitation(again)
    expect((await team(who.kwaku)).coSupervisors).toHaveLength(1)
  })
})

describe("the Team page", () => {
  it("lists them apart from the observers, with title and state", async () => {
    await joined()
    await invite({ email: "third@university.example", title: "Engineer" })

    const { coSupervisors, observers, students } = await team(who.kwaku)

    expect(coSupervisors).toMatchObject([
      {
        name: EFUA.name,
        email: EFUA.email,
        title: EFUA.title,
        status: "accepted",
        since: NOW,
      },
      { title: "Engineer", status: "pending" },
    ])
    expect(observers).toEqual([])
    expect(students).toHaveLength(1)
  })

  it("shows a co-supervisor the emails and Leave, and an observer the names only", async () => {
    await joined()

    const mine = await team(efua)

    expect(mine.coSupervisors[0]!.email).toBe(EFUA.email)
    expect(mine.may).toEqual({
      changeTeam: false,
      inviteCoSupervisor: false,
      changeSupervisor: false,
      nameLeader: false,
      leave: true,
    })

    await database
      .insert(personProjectRoles)
      .values({ projectId: id, personId: who.akua, role: "Observer" })

    const [seen] = (await team(who.akua)).coSupervisors

    expect(seen).toMatchObject({ name: EFUA.name, title: EFUA.title })
    expect(seen!.email).toBeUndefined()
  })

  it("lets them leave, and invites them again", async () => {
    await joined()
    await leaveProject({ ctx: ctx(efua), input: { projectId: id } })
    expect((await team(who.kwaku)).coSupervisors).toEqual([])
    await invite()
    expect((await team(who.kwaku)).coSupervisors).toMatchObject([
      { status: "pending" },
    ])
  })
})

it("does not stand for the lead supervisor when a project gets ready", async () => {
  await joined()
  await expect(world.propose(id, who.kwaku)).rejects.toMatchObject({
    message: "Your supervisor must accept and be confirmed first.",
  })

  await world.inviteLecturer(id, who.kwaku, LECTURER)
  await world.accept(id, who.lecturer)
  await world.propose(id, who.kwaku)
  await expect(world.agree(id, efua)).rejects.toMatchObject({
    code: "FORBIDDEN",
  })
  expect((await world.detailsOf(id)).readyAt).toBeNull()
  await world.agree(id, who.lecturer)
  expect((await world.detailsOf(id)).readyAt).not.toBeNull()
})

it("is told of the final approval, as an observer is", async () => {
  await joined()
  await world.quiet()
  expect(
    (await observersAndHelpersOn(database, id)).map(({ id: person }) => person)
  ).toEqual([efua])
  await changeProject({ ctx: ctx(who.kwaku), projectId: id }, (inside) =>
    finishProject(inside, { now: NOW })
  )
  expect(
    await database
      .select({ kind: notifications.kind })
      .from(notifications)
      .where(eq(notifications.personId, efua))
  ).toEqual([{ kind: "project_completed" }])
})

it("signs up as a lecturer with no workspace, and finds the invitation", async () => {
  await invite({ email: "new.one@university.example", name: "Dr. New One" })

  const person = await world.addPerson(
    "Dr. New One",
    "new.one@university.example"
  )

  expect((await setUpOf(database, person)).isInvited).toBe(true)
  await setUpAccount({
    ctx: ctx(person),
    input: {
      persona: "lecturer",
      phone: "+233 24 777 7777",
      university: "Ashesi University",
      department: "Mechanical",
      workspaceName: "",
    },
  })
  expect(await listWorkspacesOf({ ctx: ctx(person) })).toEqual([])
  expect(await listMyInvitations(ctx(person))).toMatchObject([
    { kind: "co_supervisor", project: { title: "Peeler" } },
  ])
})
