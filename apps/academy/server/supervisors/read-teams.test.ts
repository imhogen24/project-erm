import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { supervisorContacts, supervisorListPeople } from "@/db/schema"
import { closeProject } from "@/server/projects/close-project"
import { EFUA, LECTURER } from "@/server/projects/testing"

import { moveRequestToImhogen } from "./move-request"
import { createReplacementWorld, typed, type ReplacingTeam } from "./testing"

const world = createReplacementWorld()

const { database, ctx } = world

let team: ReplacingTeam

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const NOT_FOUND = { code: "NOT_FOUND", message: "Page not found" }

const YAA = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const names = async (actor: string, search?: string) =>
  (await world.teamsOf(actor, { search })).map(({ project }) => project.name)

const makeContact = (
  groupId: string,
  email: string,
  name = "Another contact"
) =>
  database.insert(supervisorContacts).values({
    groupId,
    name,
    email,
    position: "department_contact",
    howChecked: "Called them",
    addedBy: team.ama,
  })

const yaa = () => world.addPerson(YAA.name, YAA.email, "lecturer")

describe("who sees which teams", () => {
  it("a contact those of their department, and staff an independent team too", async () => {
    await world.anotherTeam(team, { ...YAA, id: await yaa() })

    expect(await names(team.akua)).toEqual(["Peeler"])
    expect(await names(team.ama)).toEqual(["Peeler", "Slicer"])
  })

  it("a contact also one whose request had gone to IMHOGEN and was confirmed there, and may replace that supervisor", async () => {
    const id = await world.start(team.kofi, await world.addWorkspace(team.kofi))

    await world.inviteLecturer(id, team.kofi, EFUA)

    const [request] = await world.requestsOf(id)

    await moveRequestToImhogen({
      ctx: ctx(team.akua),
      input: { requestId: request!.id, reason: "no_answer" },
    })
    await database.pool.query(
      "UPDATE supervisor_requests SET status = 'confirmed', decided_by = $1, decided_at = now() WHERE id = $2",
      [team.ama, request!.id]
    )
    await world.accept(id, team.efua)
    await world.propose(id, team.kofi)
    await world.agree(id, team.efua)

    expect(await world.teamsOf(team.akua)).toHaveLength(2)

    await world.replace({ id }, team.akua, typed(YAA, { isOnStaff: true }))

    expect((await world.requestsOf(id)).map(({ status }) => status)).toEqual([
      "withdrawn",
      "confirmed",
    ])
  })

  it("nobody one they are on or supervise, by account or by inbox", async () => {
    // Staff who observes, and a contact whose other address supervises.
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'Observer')",
      [team.ama, team.id]
    )
    await makeContact(team.mechanical, LECTURER.email)
    await makeContact(team.mechanical, "supervisor.cl3+dept@university.example")
    await world.addPerson(
      "Second address",
      "supervisor.cl3+dept@university.example",
      "lecturer"
    )

    const [{ id: second }] = (
      await database.pool.query(
        "SELECT id FROM people WHERE email LIKE 'supervisor.cl3+%'"
      )
    ).rows

    for (const actor of [team.ama, team.lecturer, second]) {
      expect(await names(actor)).toEqual([])
    }
  })

  it("not the person who was chosen and has not answered", async () => {
    await makeContact(team.mechanical, EFUA.email)

    expect(await names(team.efua)).toEqual(["Peeler"])

    await world.replace(team, team.ama)

    expect(await names(team.efua)).toEqual([])
    expect(await names(team.akua)).toEqual(["Peeler"])
  })

  it("everyone else gets Page not found", async () => {
    for (const actor of [team.kwaku, team.lecturer, team.efua]) {
      await expect(world.teamsOf(actor)).rejects.toMatchObject(NOT_FOUND)
    }
  })

  it("none before its first phase opened, and none that is closed", async () => {
    await world.start(team.kofi, await world.addWorkspace(team.kofi), {
      title: "Too early",
    })
    expect(await names(team.ama)).toEqual(["Peeler"])

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })
    expect(await names(team.ama)).toEqual([])
  })
})

describe("what a team's row says", () => {
  const row = async (now?: Date) =>
    (await world.teamsOf(team.akua, { now }))[0]!

  it("who is in place, and nothing waiting", async () => {
    expect(await row()).toMatchObject({
      project: { name: "Peeler" },
      teamKind: "university_course",
      group: "Mechanical, KNUST",
      students: ["Abena Darkoa", "Esi Mansah", "Kwaku Boateng"],
      supervisor: { name: LECTURER.name, email: LECTURER.email },
      status: { kind: "in_place" },
    })
    expect((await row()).waiting).toBeUndefined()
  })

  it("how long its phase has waited, marked from 5 working days", async () => {
    await world.submitted(team, new Date("2027-01-04T10:00:00Z"))

    const on = async (day: string) =>
      (await row(new Date(`2027-01-${day}T10:00:00Z`))).waiting

    expect(await on("04")).toEqual({ phase: 1, text: "Today", isLong: false })
    expect(await on("08")).toEqual({
      phase: 1,
      text: "4 working days",
      isLong: false,
    })
    expect(await on("11")).toEqual({
      phase: 1,
      text: "5 working days",
      isLong: true,
    })
  })

  it("who is waited for, who declined, and who can no longer supervise", async () => {
    const chosenAt = new Date("2026-12-11T09:00:00Z")

    await world.replace(team, team.akua, typed(EFUA), { now: chosenAt })

    expect(await row()).toMatchObject({
      supervisor: { name: EFUA.name },
      status: { kind: "waiting", name: EFUA.name, since: chosenAt },
    })

    await world.decline(team, team.efua)

    const declined = await row()

    expect(declined.supervisor).toBeUndefined()
    expect(declined.status).toEqual({ kind: "declined", name: EFUA.name })
  })

  it("the ones to choose first, then the longest wait, then by name", async () => {
    // The Peeler's phase has waited the longest.
    await world.submitted(team)

    const slicer = await world.anotherTeam(team, { ...YAA, id: await yaa() })

    expect(await names(team.ama)).toEqual(["Peeler", "Slicer"])

    await world.replace(slicer, team.ama)
    // Waiting for an answer is no reason to come first.
    expect(await names(team.ama)).toEqual(["Peeler", "Slicer"])

    await world.decline(slicer, team.efua)
    expect(await names(team.ama)).toEqual(["Slicer", "Peeler"])
  })

  it("searches by project, ID and supervisor", async () => {
    await world.anotherTeam(team, { ...YAA, id: await yaa() })

    const [{ project }] = await world.teamsOf(team.ama, { search: "slicer" })

    expect(await names(team.ama, project.code)).toEqual(["Slicer"])
    expect(await names(team.ama, "boakye")).toEqual(["Slicer"])
    expect(await names(team.ama, "bonsu")).toEqual(["Peeler"])
    expect(await names(team.ama, "nobody")).toEqual([])
  })
})

describe("whom the dialog offers", () => {
  it("the group's list by name, without the supervisor and the one who chooses", async () => {
    await database.insert(supervisorListPeople).values(
      [
        EFUA,
        YAA,
        {
          name: "Prof. Akua Sarpong",
          email: "department.contact@university.example",
          title: "Professor",
        },
        { ...EFUA, name: "Dr. Gone", email: "gone@university.example" },
      ].map((person) => ({
        ...person,
        groupId: team.mechanical,
        addedBy: team.ama,
      }))
    )
    await database
      .update(supervisorListPeople)
      .set({ removedAt: new Date(), removedBy: team.ama })
      .where(eq(supervisorListPeople.name, "Dr. Gone"))

    const offered = async (actor: string) =>
      (await world.teamsOf(actor))[0]!.replace.listed.map(({ name }) => name)

    expect(await offered(team.akua)).toEqual([EFUA.name, YAA.name])
    expect(await offered(team.ama)).toEqual([
      EFUA.name,
      YAA.name,
      "Prof. Akua Sarpong",
    ])
  })

  it("asks only a contact of a department about its staff", async () => {
    const domains = async (actor: string) =>
      (await world.teamsOf(actor))[0]!.replace.staffDomains

    expect(await domains(team.akua)).toEqual(["university.example"])
    expect(await domains(team.ama)).toBeUndefined()

    // Someone who is both decides as IMHOGEN.
    await makeContact(team.mechanical, "ops@imhogen.example", "Ama Owusu")
    expect(await domains(team.ama)).toBeUndefined()
  })
})
