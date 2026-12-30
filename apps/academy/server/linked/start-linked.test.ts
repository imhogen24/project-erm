import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  personProfiles,
  projectInvitations,
  projects,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"
import { readCarried } from "@/lib/carried-result"
import { projectPath } from "@/lib/project-paths"
import { refused, type Team } from "@/server/phases/testing"
import { changeForm } from "@/server/projects/change-form"
import { nameLeader } from "@/server/projects/change-people"
import { inviteObserver } from "@/server/projects/invite"
import { projectSetup } from "@/server/projects/project-setup"
import { LECTURER, NOW } from "@/server/projects/testing"
import { askForReplacement } from "@/server/supervisors/ask-for-replacement"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { createLinkedWorld, PEELER } from "./testing"

// Each test takes a project through an approval first.
vi.setConfig({ testTimeout: 40_000 })

const world = createLinkedWorld()

const { database, ctx, startOne } = world

let team: Team

beforeEach(async () => {
  team = await world.approvedLine()
})

afterAll(async () => {
  await database.pool.end()
})

// How much there is of everything a start makes.
async function amounts() {
  const { rows } = await database.pool.query(
    `SELECT (SELECT count(*)::int FROM projects) AS projects,
       (SELECT count(*)::int FROM project_details) AS details,
       (SELECT count(*)::int FROM person_project_roles) AS roles,
       (SELECT count(*)::int FROM supervisor_requests) AS requests,
       (SELECT count(*)::int FROM project_invitations) AS invitations,
       (SELECT count(*)::int FROM project_links) AS links,
       (SELECT count(*)::int FROM notifications) AS notifications,
       (SELECT value FROM counters WHERE name = 'project') AS counter`
  )

  return rows[0]
}

async function refusedWhole(starting: () => Promise<string>, message: string) {
  const before = await amounts()
  const sent = world.sent().length

  expect(await refused(starting())).toBe(message)
  expect(await amounts()).toEqual(before)
  expect(world.sent()).toHaveLength(sent)
}

describe("the form of a result", () => {
  it("starts from the result and the source, with no dates and everyone ticked", async () => {
    expect(await world.formOf(team)).toEqual({
      startsAs: {
        title: PEELER,
        problemStatement:
          'The line "HQCF Cassava Flour Line" needs a custom machine: Abrasive Drum Peeler (Food-Grade). Its duty is 1,150 kg/hr; <2% peel residue.',
        academicLevel: "final_year_capstone",
        defenceDate: "",
        durationWeeks: "",
        output: "machine",
        researchFirst: "no",
        teamKind: "university_course",
        group: "Mechanical, KNUST",
      },
      students: [
        {
          id: team.kwaku,
          name: "Kwaku Boateng",
          roles: ["PL", "DE"],
          isLeader: true,
        },
        { id: team.esi, name: "Esi Mansah", roles: ["AN"], isLeader: false },
      ],
      supervisor: LECTURER.name,
    })
  })
})

describe("starting a linked project", () => {
  it("makes the project with its students, its supervisor's invitation and the link", async () => {
    await world.quiet()

    const id = await startOne(team, "EQ-02", { form: { title: "Peeler 1" } })

    expect(await world.projectOf(id)).toMatchObject({
      name: "Peeler 1",
      serviceTrack: "AC-PD",
      status: "active",
    })
    expect(await world.detailsOf(id)).toMatchObject({
      workspaceId: team.workspace,
      output: "machine",
      researchFirst: false,
      groupId: team.mechanical,
    })
    expect(await world.rolesOf(id, team.kwaku)).toEqual(["PL", "DE"])
    expect(await world.rolesOf(id, team.esi)).toEqual(["AN"])
    expect(await world.rolesOf(id, team.lecturer)).toEqual([])
    expect(await projectSetup(database, id)).toMatchObject({
      form: { isDone: true },
      team: { isDone: true },
      supervisor: { isDone: false, missing: "Has not accepted yet" },
      calendar: { isDone: false, missing: "Not proposed yet" },
    })

    const [link] = await world.links()

    expect(link).toMatchObject({
      projectId: id,
      sourceProjectId: team.id,
      workbook: "03D",
      version: 1,
      resultId: "EQ-02",
      startedBy: team.kwaku,
      startedAt: NOW,
    })
    // What the approved work says, whatever the form was changed to.
    expect(readCarried(link!.carried)).toMatchObject({
      id: "EQ-02",
      name: PEELER,
      duty: "1,150 kg/hr; <2% peel residue",
    })
  })

  it("tells each added student and the supervisor, and nobody of what they did themselves", async () => {
    await world.quiet()

    const id = await startOne(team)

    expect(await world.bellOf(team.esi)).toEqual([
      {
        kind: "added_to_project",
        title: `You were added to ${PEELER}`,
        text: "Analysis & Simulation Engineer",
        path: projectPath(id),
      },
    ])
    expect(await world.bellOf(team.lecturer)).toMatchObject([
      {
        kind: "project_invited",
        title: `Kwaku Boateng invites you to ${PEELER}`,
      },
    ])
    expect(await world.bellOf(team.kwaku)).toEqual([])
    // Nobody is asked to confirm the supervisor again.
    expect(await world.bellOf(team.akua)).toEqual([])
    expect(world.sent()).toEqual([
      [LECTURER.email, expect.stringContaining(PEELER)],
    ])
  })

  it("adds only the ticked students, and the leader always", async () => {
    const id = await startOne(team, "EQ-02", { students: [] })

    expect(await world.rolesOf(id, team.kwaku)).toEqual(["PL", "DE"])
    expect(await world.rolesOf(id, team.esi)).toEqual([])
  })

  it("does not copy an observer", async () => {
    const nana = await world.addPerson(
      "Nana Adjei",
      "nana@university.example",
      "lecturer"
    )

    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        ...(await world.emailOf(nana)),
        kind: "observer",
      },
      now: NOW,
    })
    await world.accept(team.id, nana)

    const id = await startOne(team)

    expect(await world.rolesOf(id, nana)).toEqual([])
    expect(
      await database
        .select({ kind: projectInvitations.kind })
        .from(projectInvitations)
        .where(eq(projectInvitations.projectId, id))
    ).toEqual([{ kind: "supervisor" }])
    // Nor may they start one.
    await refusedWhole(
      () => startOne(team, "EQ-05", { actor: nana }),
      "Only the Project Lead can do this."
    )
  })
})

describe("who may start one", () => {
  it("is the leader alone", async () => {
    for (const actor of [team.esi, team.lecturer]) {
      await refusedWhole(
        () => startOne(team, "EQ-02", { actor }),
        "Only the Project Lead can do this."
      )
    }

    for (const actor of [team.abena, team.ama, team.akua]) {
      await refusedWhole(
        () => startOne(team, "EQ-02", { actor }),
        "Page not found"
      )
    }
  })

  it("is not an association's mentor", async () => {
    const mentor = await world.addPerson(
      "Ing. Yaa Boakye",
      "yaa.boakye@millworks.example",
      "lecturer"
    )

    await database.pool.query(
      `INSERT INTO person_project_roles (project_id, person_id, role)
       VALUES ('${team.id}', '${mentor}', 'Mentor')`
    )
    expect(
      (await world.listOf(team, mentor)).rows.every(({ start }) => !start)
    ).toBe(true)
    await refusedWhole(
      () => startOne(team, "EQ-02", { actor: mentor }),
      "Only the Project Lead can do this."
    )
  })

  it("is the leader of now, once another was named", async () => {
    await nameLeader({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        leaderId: team.esi,
        leaves: "no",
        roles: ["DE"],
      },
    })
    await refusedWhole(
      () => startOne(team),
      "Only the Project Lead can do this."
    )

    const id = await startOne(team, "EQ-02", { actor: team.esi })

    expect(await world.rolesOf(id, team.esi)).toEqual(["PL", "AN"])
    expect(await world.rolesOf(id, team.kwaku)).toEqual(["DE"])
  })
})

describe("what a caller cannot send", () => {
  it("is another route, whether or not it is open", async () => {
    await refusedWhole(
      () =>
        startOne(team, "EQ-02", {
          form: { output: "new_line" },
          rules: world.openRules,
        }),
      "A linked project keeps its route."
    )
    await refusedWhole(
      () =>
        startOne(team, "EQ-02", {
          form: { researchFirst: "yes" },
          rules: world.openRules,
        }),
      "A linked project keeps its route."
    )
  })

  it("is a student who is not on the source", async () => {
    for (const stranger of [team.abena, team.lecturer, "nobody"]) {
      await refusedWhole(
        () => startOne(team, "EQ-02", { students: [team.esi, stranger] }),
        "The team changed. Reload the page."
      )
    }
  })

  it("is a result of their own", async () => {
    await refusedWhole(
      () => startOne(team, "EQ-01"),
      "EQ-01 is no longer in the approved work. Reload the page."
    )
    await refusedWhole(
      () => startOne(team, "EQ-99"),
      "EQ-99 is no longer in the approved work. Reload the page."
    )

    // Data beside the form is not read.
    const mine = {
      students: [team.esi],
      carried: { name: "Mine" },
      version: 7,
    }

    const id = await startOne(team, "EQ-02", mine)
    const [link] = await world.links()

    expect(link).toMatchObject({ projectId: id, version: 1 })
    expect(readCarried(link!.carried).name).toBe(PEELER)
  })

  it("is a form with no defence date", async () => {
    await refusedWhole(
      () => startOne(team, "EQ-02", { form: { defenceDate: "" } }),
      "Pick a date after today."
    )
  })
})

describe("why one cannot start", () => {
  it("is the plan, with the machines beside a process, on the page and on the server", async () => {
    const message =
      "Academy Free allows 1 active project, and 1 linked machine project beside each process project."

    const peeler = await startOne(team)

    await refusedWhole(() => startOne(team, "EQ-05"), message)
    expect(await world.listOf(team)).toMatchObject({
      started: 1,
      whyNone: message,
    })
    expect(await world.formOf(team, "EQ-05")).toEqual({ refused: message })

    await world.closeEarly(peeler, team.kwaku)
    expect(await world.shownOf(team)).toEqual([
      ["EQ-02", "waiting", true],
      ["EQ-05", "waiting", true],
      ["EQ-07", "waiting", true],
    ])
  })

  it("is the plan's message of today beside another project", async () => {
    // The line is finished, and its machine takes the one place.
    await startOne(team)
    await world.setStatus(team.id, "completed")
    await refusedWhole(
      () => startOne(team, "EQ-05"),
      "Academy Free allows 1 active project."
    )
  })

  it("is more students than the plan allows, shown at the students", async () => {
    await world.setWorkspace(team.workspace, {
      ownLimits: { studentsInTeam: 1 },
    })
    await refusedWhole(
      () => startOne(team),
      "This workspace allows 1 student in a team."
    )
    await expect(startOne(team)).rejects.toMatchObject({
      code: "LIMIT_EXCEEDED",
      cause: { issues: [{ path: ["students"] }] },
    })
    await startOne(team, "EQ-02", { students: [] })
  })

  it("is the plan's four students of today", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    for (const each of [team.abena, team.yaw, team.kofi]) {
      await world.join(team.id, team.kwaku, each, ["CA"])
    }

    await world.setWorkspace(team.workspace, { plan: "academy_free" })

    const students = [team.esi, team.abena, team.yaw, team.kofi]

    await refusedWhole(
      () => startOne(team, "EQ-02", { students }),
      "Academy Free allows 4 students in a team."
    )
    await startOne(team, "EQ-02", { students: students.slice(1) })
  })

  it("is a source that was closed early, and not one that is completed", async () => {
    await world.setStatus(team.id, "completed")
    expect(await world.shownOf(team)).toContainEqual(["EQ-02", "waiting", true])
    await startOne(team)

    await world.setStatus(team.id, "active")
    await world.closeEarly(team.id, team.kwaku)
    await refusedWhole(() => startOne(team, "EQ-05"), "This project is closed.")
    expect((await world.listOf(team)).whyNone).toBe("This project is closed.")
  })

  it("is a route that is not open", async () => {
    await refusedWhole(
      () =>
        startOne(team, "EQ-02", {
          rules: { ...world.openRules, open: [] },
        }),
      "Academy has no route for this result."
    )
  })

  it("is another start at the same moment: one project is made", async () => {
    const said = await world.inOrder(team, [
      async () => {
        await startOne(team)
      },
      async () => {
        await startOne(team)
      },
    ])

    expect(said).toEqual([
      "it was not refused",
      "EQ-02 has already started a project.",
    ])
    expect(await world.links()).toHaveLength(1)
    expect(await database.select().from(projects)).toHaveLength(2)
  })

  it("is the last step: with 20 invitations sent today, nothing is left behind", async () => {
    await database.insert(projectInvitations).values(
      Array.from({ length: 20 }, (_, index) => ({
        projectId: team.id,
        name: "Somebody Else",
        email: `somebody${index}@university.example`,
        kind: "observer" as const,
        status: "withdrawn" as const,
        invitedBy: team.kwaku,
        lastSentBy: team.kwaku,
        lastSentAt: NOW,
        answeredBy: team.kwaku,
        answeredAt: NOW,
      }))
    )
    await refusedWhole(
      () => startOne(team),
      "You have sent 20 invitations today. Try again tomorrow."
    )
  })
})

describe("the supervisor of the new project", () => {
  const requestOf = async (projectId: string) =>
    (await world.requestsOf(projectId))[0]

  it("keeps the confirmation of the source, which the log names, and must accept again", async () => {
    const [earlier] = await world.requestsOf(team.id)
    const id = await startOne(team)
    const request = await requestOf(id)

    expect(request).toMatchObject({
      status: "confirmed",
      keepsRequestId: earlier!.id,
      supervisorEmail: LECTURER.email,
      decidedBy: earlier!.decidedBy,
      decidedAt: earlier!.decidedAt,
    })
    expect(
      await database
        .select({ action: supervisorLog.action, value: supervisorLog.newValue })
        .from(supervisorLog)
        .where(eq(supervisorLog.requestId, request!.id))
    ).toEqual([
      {
        action: "request_asked",
        value: expect.objectContaining({ keepsRequestId: earlier!.id }),
      },
    ])

    // Confirmed, but on the project only once they accept.
    await world.propose(id, team.kwaku).catch(() => undefined)
    await expect(world.agree(id, team.lecturer)).rejects.toThrow()
    await expect(world.view({ id }, team.lecturer)).rejects.toThrow(
      "Page not found"
    )

    await world.accept(id, team.lecturer)
    await world.propose(id, team.kwaku)
    await world.agree(id, team.lecturer)
    expect((await projectSetup(database, id)).isReady).toBe(true)
  })

  it("is asked for the normal way once the kind of team or its group is another", async () => {
    await world.quiet()

    const independent = await startOne(team, "EQ-02", {
      form: { teamKind: "independent", group: "" },
    })

    expect(await requestOf(independent)).toMatchObject({
      status: "waiting",
      waitsFor: "imhogen",
      keepsRequestId: null,
    })
    expect(await world.bellOf(team.ama)).toMatchObject([
      { kind: "supervisor_to_confirm" },
    ])
    expect((await world.bellOf(team.lecturer)).map(({ kind }) => kind)).toEqual(
      ["project_invited"]
    )

    await world.closeEarly(independent, team.kwaku)

    // A department Academy does not list.
    const typed = await startOne(team, "EQ-02", {
      form: { group: "Mining, UMaT" },
    })

    expect(await requestOf(typed)).toMatchObject({
      status: "waiting",
      imhogenReason: "no_contact",
      keepsRequestId: null,
    })
  })

  // Nobody is asked and nobody is invited.
  async function expectNobody() {
    expect(await world.formOf(team)).toMatchObject({ supervisor: undefined })
    await world.quiet()

    const id = await startOne(team)

    expect(await world.requestsOf(id)).toEqual([])
    expect(
      await database
        .select()
        .from(projectInvitations)
        .where(eq(projectInvitations.projectId, id))
    ).toEqual([])
    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(await projectSetup(database, id)).toMatchObject({
      supervisor: { missing: "No supervisor yet" },
    })

    return id
  }

  it("is nobody while a replacement is open", async () => {
    await askForReplacement({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        reason: "has_left",
        details: "They moved to another university.",
        name: "",
        email: "",
      },
      now: NOW,
    })
    await expectNobody()
  })

  it("is nobody once they match a student", async () => {
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))
    expect(
      await isConfirmedSupervisor(database, {
        projectId: team.id,
        personId: team.lecturer,
      })
    ).toBe(false)
    await expectNobody()
  })

  it("is nobody once they no longer hold the role", async () => {
    await database.pool.query(
      `DELETE FROM person_project_roles WHERE project_id = '${team.id}' AND role = 'SUP'`
    )
    await expectNobody()
  })

  it("is nobody without a confirmed request", async () => {
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not on the staff." })
      .where(eq(supervisorRequests.projectId, team.id))
    await expectNobody()
  })
})

describe("afterwards", () => {
  it("the link cannot be changed or deleted", async () => {
    await startOne(team)

    for (const statement of [
      "UPDATE project_links SET result_id = 'EQ-05'",
      "DELETE FROM project_links",
    ]) {
      await expect(database.pool.query(statement)).rejects.toThrow(
        "project_links lines cannot be changed or deleted"
      )
    }
  })

  it("the route cannot change, and the rest of the form can", async () => {
    const id = await startOne(team)

    const change = async (
      form: Parameters<typeof world.formFor>[0],
      open?: typeof world.allRoutes
    ) =>
      changeForm({
        ctx: ctx(team.kwaku),
        input: {
          projectId: id,
          revision: (await world.detailsOf(id)).revision,
          form: world.formFor(form),
          newRoute: "AC-PR-B",
        },
        now: NOW,
        open,
      })

    // Also while the other route is closed to everyone.
    for (const open of [undefined, world.allRoutes]) {
      await expect(change({ output: "new_line" }, open)).rejects.toThrow(
        "A linked project keeps its route."
      )
    }

    expect((await world.projectOf(id)).serviceTrack).toBe("AC-PD")
    await change({ title: "Peeler 2" })
    expect((await world.projectOf(id)).name).toBe("Peeler 2")
  })

  it("closing one does not close the other", async () => {
    const id = await startOne(team)

    await world.closeEarly(team.id, team.kwaku)
    expect((await world.projectOf(id)).status).toBe("active")
  })
})
