import { createFakeTransport, type FakeTransport } from "@imhogen/engine/email"
import { and, asc, eq } from "drizzle-orm"

import {
  accessLog,
  auditLog,
  notifications,
  people,
  personCompanyRoles,
  personProfiles,
  personProjectRoles,
  projectDetails,
  projectInvitations,
  serviceTracks,
  supervisorContacts,
  supervisorGroups,
  supervisorListPeople,
  supervisorRequests,
  workspaces,
  type Role,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
} from "@/db/testing"
import { proposedDates } from "@/lib/project-calendar"
import type { ProjectForm } from "@/lib/project-fields"
import { routes } from "@/lib/project-routes"
import type { TeamRole } from "@/lib/role-names"
import { createWorkspace } from "@/server/workspaces/create-workspace"

import { acceptInvitation } from "./answer-invitation"
import { calendarsOf } from "./calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
  type SeenCalendar,
} from "./change-calendar"
import { createProject } from "./create-project"
import { inviteStudent, inviteSupervisor } from "./invite"

// The people and projects the tests of this folder share: a department with a
// contact and a listed lecturer, an association, and the sheet's team.

// Before every date of the sheet's calendar.
export const NOW = new Date("2026-12-10T09:00:00Z")

export const FORM: ProjectForm = {
  title: "Peeler",
  problemStatement:
    "Design and test a safe, high-throughput cassava peeling machine.",
  academicLevel: "final_year_capstone",
  defenceDate: "2027-04-15",
  durationWeeks: "16",
  output: "machine",
  researchFirst: "no",
  teamKind: "university_course",
  group: "Mechanical, KNUST",
}

export const START = "2027-01-04"

export const LECTURER = {
  name: "Dr. K. Mensah-Bonsu",
  email: "supervisor.cl3@university.example",
  title: "Senior Lecturer (Course PM)",
}

export const EFUA = {
  name: "Dr. Efua Quaye",
  email: "efua.quaye@university.example",
  title: "Senior Lecturer",
}

const KNUST = "KNUST — Kwame Nkrumah Univ. of Science & Tech"

export function createWorld() {
  const database = createTestDatabase()
  let transport: FakeTransport = createFakeTransport()
  let phones = 0

  const ctx = (actor: string) => ({ database, actor, transport })

  // What tests start from, made once for each file (db/testing.ts), with the
  // emails that were sent on the way.
  function once<T>(build: () => Promise<T>) {
    const start = startOf(database, async () => {
      const value = await build()

      return { value, sent: transport.sent, phones }
    })

    return async () => {
      const { value, sent, phones: count } = await start()

      transport = createFakeTransport()
      transport.sent.push(...sent)
      phones = count

      return value
    }
  }

  async function addPerson(
    name: string,
    email: string,
    persona?: "student" | "lecturer",
    emailVerified = true
  ) {
    const [person] = await database
      .insert(people)
      .values({ name, email, emailVerified })
      .returning()

    if (persona) {
      phones += 1
      await database.insert(personProfiles).values({
        personId: person!.id,
        persona,
        phone: `+23324${String(1_000_000 + phones)}`,
        university: KNUST,
        department: "Mechanical",
      })
    }

    return person!.id
  }

  const addWorkspace = async (owner: string, name = "Capstone") =>
    (await createWorkspace({ ctx: ctx(owner), input: { name } })).id

  // Every route is open, as in the stages to come.
  async function start(
    leader: string,
    workspaceId: string,
    form: Partial<ProjectForm> = {}
  ) {
    const { projectId } = await createProject({
      ctx: ctx(leader),
      input: { workspaceId, form: { ...FORM, ...form } },
      now: NOW,
      open: serviceTracks,
    })

    return projectId
  }

  async function emailOf(personId: string) {
    const [person] = await database
      .select({ name: people.name, email: people.email })
      .from(people)
      .where(eq(people.id, personId))

    return person!
  }

  async function invitationOf(projectId: string, email: string) {
    const rows = await database
      .select()
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.email, email)
        )
      )
      .orderBy(asc(projectInvitations.invitedAt), asc(projectInvitations.id))

    return rows.at(-1)!
  }

  async function accept(projectId: string, personId: string, now = NOW) {
    const { id } = await invitationOf(
      projectId,
      (await emailOf(personId)).email
    )

    return acceptInvitation({
      ctx: ctx(personId),
      input: { invitationId: id },
      now,
    })
  }

  // Invites a student with an account, who accepts.
  async function join(
    projectId: string,
    leader: string,
    personId: string,
    roles: TeamRole[] = ["DE"]
  ) {
    await inviteStudent({
      ctx: ctx(leader),
      input: { projectId, ...(await emailOf(personId)), roles },
      now: NOW,
    })
    await accept(projectId, personId)
  }

  const inviteLecturer = (
    projectId: string,
    leader: string,
    supervisor: { name: string; email: string; title: string } = LECTURER
  ) =>
    inviteSupervisor({
      ctx: ctx(leader),
      input: { projectId, ...supervisor },
      now: NOW,
    })

  async function detailsOf(projectId: string) {
    const [details] = await database
      .select()
      .from(projectDetails)
      .where(eq(projectDetails.projectId, projectId))

    return details!
  }

  async function openCalendar(projectId: string) {
    const { open } = await calendarsOf(database, projectId)

    return open
  }

  async function seenOf(projectId: string): Promise<SeenCalendar | undefined> {
    const open = await openCalendar(projectId)

    return open && { calendarId: open.id, revision: open.revision }
  }

  // The calendar on the dates the app proposes, for the project's own route.
  async function calendarForm(projectId: string, startDate = START) {
    const { serviceTrack } = (await database.query.projects.findFirst({
      where: (project, { eq: is }) => is(project.id, projectId),
    }))!

    const { phases } = routes[serviceTrack]

    const dates = proposedDates({
      start: startDate,
      defence: (await detailsOf(projectId)).defenceDate,
      phases: phases.length,
    })

    return {
      startDate,
      dates: Object.fromEntries(
        phases.map(({ number }, index) => [number, dates[index]!])
      ),
    }
  }

  const propose = async (projectId: string, leader: string) =>
    proposeCalendar({
      ctx: ctx(leader),
      input: {
        projectId,
        seen: await seenOf(projectId),
        form: await calendarForm(projectId),
      },
      now: NOW,
    })

  const agree = async (projectId: string, supervisor: string) =>
    agreeCalendar({
      ctx: ctx(supervisor),
      input: { projectId, seen: (await seenOf(projectId))! },
      now: NOW,
    })

  // Takes a new project all the way to Ready.
  async function makeReady(
    projectId: string,
    leader: string,
    lecturer: string
  ) {
    await inviteLecturer(projectId, leader)
    await accept(projectId, lecturer)
    await propose(projectId, leader)
    await agree(projectId, lecturer)
  }

  const bellOf = (personId: string) =>
    database
      .select({
        kind: notifications.kind,
        title: notifications.title,
        text: notifications.text,
        path: notifications.path,
      })
      .from(notifications)
      .where(eq(notifications.personId, personId))
      .orderBy(asc(notifications.createdAt))

  const sent = () => transport.sent.map(({ to, subject }) => [to, subject])

  // Forgets what was told so far.
  async function quiet() {
    transport.sent.length = 0
    await database.pool.query("TRUNCATE notifications")
  }

  async function rolesOf(projectId: string, personId: string): Promise<Role[]> {
    const rows = await database
      .select({ role: personProjectRoles.role })
      .from(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, projectId),
          eq(personProjectRoles.personId, personId)
        )
      )
      .orderBy(asc(personProjectRoles.role))

    return rows.map(({ role }) => role)
  }

  const requestsOf = (projectId: string) =>
    database
      .select()
      .from(supervisorRequests)
      .where(eq(supervisorRequests.projectId, projectId))
      .orderBy(asc(supervisorRequests.askedAt), asc(supervisorRequests.id))

  const accessLines = (projectId: string) =>
    database
      .select({
        action: accessLog.action,
        actorId: accessLog.actorId,
        email: accessLog.email,
        roles: accessLog.roles,
      })
      .from(accessLog)
      .where(eq(accessLog.projectId, projectId))
      .orderBy(asc(accessLog.createdAt))

  const auditLines = (projectId: string) =>
    database
      .select({
        action: auditLog.action,
        field: auditLog.field,
        oldValue: auditLog.oldValue,
        newValue: auditLog.newValue,
        reason: auditLog.reason,
      })
      .from(auditLog)
      .where(eq(auditLog.projectId, projectId))
      .orderBy(asc(auditLog.createdAt))

  const setUp = once(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
    transport = createFakeTransport()
    phones = 0

    const student = (name: string, email: string) =>
      addPerson(name, `${email}@university.example`, "student")

    const kwaku = await student("Kwaku Boateng", "student.lead")
    const esi = await student("Esi Mansah", "design.lead")
    const abena = await student("Abena Darkoa", "cad.specialist")
    const yaw = await student("Yaw Frimpong", "analysis.eng")
    const kofi = await student("Kofi Asante", "association.contact")
    const lecturer = await addPerson(LECTURER.name, LECTURER.email, "lecturer")

    const akua = await addPerson(
      "Prof. Akua Sarpong",
      "department.contact@university.example",
      "lecturer"
    )

    const ama = await addPerson("Ama Owusu", "ops@imhogen.example")

    await database
      .insert(personCompanyRoles)
      .values({ personId: ama, role: "IMHOGEN" })

    const [mechanical, association] = await database
      .insert(supervisorGroups)
      .values([
        {
          kind: "department",
          university: KNUST,
          department: "Mechanical",
          emailDomains: ["university.example"],
          createdBy: ama,
        },
        {
          kind: "association",
          name: "MechEng Student Assoc.",
          createdBy: ama,
        },
      ])
      .returning()

    await database.insert(supervisorContacts).values({
      groupId: mechanical!.id,
      name: "Prof. Akua Sarpong",
      email: "department.contact@university.example",
      position: "department_contact",
      howChecked: "Called the department office",
      addedBy: ama,
    })
    await database.insert(supervisorListPeople).values({
      ...LECTURER,
      groupId: mechanical!.id,
      addedBy: akua,
    })

    return {
      kwaku,
      esi,
      abena,
      yaw,
      kofi,
      lecturer,
      akua,
      ama,
      mechanical: mechanical!.id,
      association: association!.id,
      // Academy Free, with one project and four students.
      workspace: await addWorkspace(kwaku),
    }
  })

  const setWorkspace = (
    workspaceId: string,
    values: Partial<typeof workspaces.$inferInsert>
  ) =>
    database
      .update(workspaces)
      .set(values)
      .where(eq(workspaces.id, workspaceId))

  return {
    database,
    ctx,
    once,
    transport: () => transport,
    setUp,
    addPerson,
    addWorkspace,
    setWorkspace,
    start,
    emailOf,
    invitationOf,
    accept,
    join,
    inviteLecturer,
    detailsOf,
    openCalendar,
    seenOf,
    calendarForm,
    propose,
    agree,
    makeReady,
    bellOf,
    sent,
    quiet,
    rolesOf,
    requestsOf,
    accessLines,
    auditLines,
  }
}

export type People = Awaited<
  ReturnType<ReturnType<typeof createWorld>["setUp"]>
>
