import { randomInt, randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"
import { addComment } from "@imhogen/engine/comments/comments"
import { createFakeTransport } from "@imhogen/engine/email"
import { unreadCount } from "@imhogen/engine/notifications/notifications"
import { systemActor } from "@imhogen/engine/system"
import { createEmailVerificationToken } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { and, eq } from "drizzle-orm"

// The app definition, which the project functions read.
import "@/lib/tools"

import { createDatabase, type Database } from "@/db"
import type { PlanKey } from "@/db/plans"
import {
  accounts,
  files,
  notifications,
  people,
  personProfiles,
  personProjectRoles,
  projectPhases,
  projects,
  serviceTracks,
  supervisorRequests,
  toolRecords,
  workspaces,
  type JsonObject,
  type Role,
  type ServiceTrack,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { gateOf } from "@/lib/gates"
import { proposedDates } from "@/lib/project-calendar"
import type { ProjectForm } from "@/lib/project-fields"
import { projectPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import type { ContactFields, GroupFields } from "@/lib/group-fields"
import { groupPath } from "@/lib/groups"
import type { TeamKind } from "@/db/supervisor-lists"
import { workspacePath } from "@/lib/workspace-path"
import { savePersonDetails } from "@/server/accounts/save-person-details"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { FEA_RESULTS, MASTER_BOM, MASTER_SPEC } from "@/lib/tool-id"
import { seededScreens, settledNextScreens } from "@/scripts/db/seed-data"
import { linePhaseRecords } from "@/scripts/db/seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "@/scripts/db/seed-equipment"
import { feasibilityAnswers } from "@/scripts/db/seed-feasibility"
import { fillScreens } from "@/scripts/db/seed-screens"
import {
  partWithDocument,
  sampleFeaHotspotsPayload,
  samplePartsPhase,
} from "@/samples/parts"
import { changeLimit } from "@/server/limits/change-limit"
import { askForChange } from "@/server/phases/ask-change"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { approveChange } from "@/server/phases/decide-change"
import { answerMark } from "@/server/phases/decide-mark"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { changeRoles } from "@/server/projects/change-people"
import { calendarsOf } from "@/server/projects/calendar-rows"
import {
  agreeCalendar,
  proposeCalendar,
} from "@/server/projects/change-calendar"
import { createProject } from "@/server/projects/create-project"
import {
  inviteObserver,
  inviteStudent,
  inviteSupervisor,
} from "@/server/projects/invite"
import { listMyInvitations } from "@/server/projects/my-invitations"
import { lockProject } from "@/server/projects/with-project"
import { decideRequest } from "@/server/supervisors/decide-request"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { addStaff } from "@/server/staff/staff"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { addContact } from "@/server/supervisors/change-contacts"
import {
  chooseUnanswered,
  openReplacementOf,
} from "@/server/supervisors/replacements"
import { addGroup } from "@/server/supervisors/save-group"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

export const PASSWORD = "correct-horse-battery"

// Each helper opens its own connection and closes it, so a test never holds one
// while the browser runs. Emails are random, so tests never collide and can be
// run again against the same dev database.
export async function withDatabase<T>(run: (database: Database) => Promise<T>) {
  const url = process.env.DATABASE_URL

  if (!url) {
    throw new Error("DATABASE_URL is not set. Run with `bun run test:e2e`.")
  }

  const database = createDatabase(url)

  try {
    return await run(database)
  } finally {
    await database.pool.end()
  }
}

// On example.com, which no inbox can have: the server never hands these emails
// to the real provider.
export function newEmail() {
  return `${randomUUID()}@example.com`
}

// Someone whose email is already confirmed, and who has set up their account
// unless the test is about doing that.
export async function makePerson(
  name = "Yaw Frimpong",
  {
    setUp = true,
    persona = "student",
  }: { setUp?: boolean; persona?: "student" | "lecturer" } = {}
) {
  const email = newEmail()

  const id = await withDatabase(async (database) => {
    const [person] = await database
      .insert(people)
      .values({ name, email, emailVerified: true, accountType: "client" })
      .returning({ id: people.id })

    await database.insert(accounts).values({
      personId: person!.id,
      accountId: person!.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
    })

    if (setUp) {
      await savePersonDetails({
        ctx: { database, actor: person!.id },
        input: {
          persona,
          // A lecturer's matches no student's, or they could not supervise.
          phone:
            persona === "student"
              ? "+233 24 123 4567"
              : `+233 50 ${randomInt(2_000_000, 10_000_000)}`,
          university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
          department: "Mechanical",
        },
      })
    }

    return person!.id
  })

  return { id, name, email }
}

// As the command staff:add does.
export async function makeStaff(email: string) {
  await withDatabase((database) => addStaff(database, email))
}

// A department or an association, added by a member of staff as the app does.
export async function makeGroup(staff: string, input: GroupFields) {
  return withDatabase(async (database) => {
    const { id } = await addGroup({ ctx: { database, actor: staff }, input })

    return { id, path: groupPath(id) }
  })
}

export async function makeContact(
  staff: string,
  groupId: string,
  contact: Pick<ContactFields, "name" | "email" | "position">
) {
  await withDatabase((database) =>
    addContact({
      ctx: { database, actor: staff, transport: createFakeTransport() },
      input: { ...contact, groupId, howChecked: "Called the office" },
    })
  )
}

// A project whose team has one student, who asks for this supervisor: of an
// association's team, of an independent one without a group, or of a course.
export async function askSupervisor(
  student: { id: string },
  supervisor: { name: string; email: string },
  {
    groupId,
    teamKind = groupId ? "student_association" : "independent",
    project,
  }: { groupId?: string; teamKind?: TeamKind; project: string }
) {
  return withDatabase(async (database) => {
    const [made] = await database
      .insert(projects)
      .values({
        name: project,
        // As long as a real one, such as IGA-2026-014: it stays on one line, so a longer
        // one would stick out of its card on a phone.
        requestId: `IGA-${randomUUID().slice(0, 8)}`,
        serviceTrack: "AC-PD",
      })
      .returning({ id: projects.id })

    await database
      .insert(personProjectRoles)
      .values({ projectId: made!.id, personId: student.id, role: "PL" })

    return askForSupervisor({
      ctx: { database, actor: student.id, transport: createFakeTransport() },
      input: {
        ...supervisor,
        projectId: made!.id,
        teamKind,
        groupId,
      },
    })
  })
}

// A department's contact with an account set up as a lecturer, who has
// no workspace.
export async function makeLecturerContact(staff: string, groupId: string) {
  const person = await makePerson("Prof. Akua Sarpong", { setUp: false })

  await withDatabase((database) =>
    savePersonDetails({
      ctx: { database, actor: person.id },
      input: {
        persona: "lecturer",
        phone: "+233 54 123 4567",
        university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
        department: "Mechanical",
      },
    })
  )
  await makeContact(staff, groupId, {
    name: person.name,
    email: person.email,
    position: "department_contact",
  })

  return person
}

// Made as the app makes one, so its owner is its first member.
export async function makeWorkspace(owner: string, name: string) {
  return withDatabase(async (database) => {
    const { id } = await createWorkspace({
      ctx: { database, actor: owner },
      input: { name },
    })

    return { id, name, path: workspacePath(id) }
  })
}

// Adds them as the owner would, which tells them in the bell.
export async function joinWorkspace(
  workspaceId: string,
  owner: string,
  personId: string
) {
  await withDatabase((database) =>
    addWorkspaceMember({
      ctx: { database, actor: owner },
      input: { workspaceId, personId },
    })
  )
}

export async function putOnPlan(
  workspaceId: string,
  plan: PlanKey,
  endsOn: string | null = null
) {
  await withDatabase((database) =>
    setWorkspacePlan({
      ctx: { database, actor: systemActor },
      input: { workspaceId, plan, endsOn },
    })
  )
}

// Gives a workspace its own limit of students in a team.
export async function limitStudents(workspaceId: string, most: number) {
  await withDatabase((database) =>
    database
      .update(workspaces)
      .set({ ownLimits: { studentsInTeam: most } })
      .where(eq(workspaces.id, workspaceId))
  )
}

// Inserted directly, so a test can pick when it was made.
export async function addNotification(
  personId: string,
  title: string,
  createdAt: Date,
  path = "/",
  text?: string
) {
  return withDatabase(async (database) => {
    const [added] = await database
      .insert(notifications)
      .values({
        personId,
        kind: "added_to_workspace",
        title,
        path,
        text,
        createdAt,
      })
      .returning({ id: notifications.id })

    return added!.id
  })
}

export async function unreadOf(personId: string) {
  return withDatabase((database) => unreadCount(database, personId))
}

export async function accountOf(email: string) {
  return withDatabase(async (database) => {
    const [person] = await database
      .select({
        name: people.name,
        accountType: people.accountType,
        emailVerified: people.emailVerified,
      })
      .from(people)
      .where(eq(people.email, email))

    return person
  })
}

// What someone's setup saved: who they are, and the workspaces they made.
export async function setUpOf(personId: string) {
  return withDatabase(async (database) => {
    const [profile] = await database
      .select({
        persona: personProfiles.persona,
        phone: personProfiles.phone,
        university: personProfiles.university,
        department: personProfiles.department,
      })
      .from(personProfiles)
      .where(eq(personProfiles.personId, personId))

    const made = await database
      .select({ name: workspaces.name, plan: workspaces.plan })
      .from(workspaces)
      .where(eq(workspaces.createdBy, personId))

    return { profile, workspaces: made }
  })
}

// The link in the confirm-email message. It is never stored, and a test never
// reads a real inbox, so the test signs the same token the server would.
// `lastsSeconds` below zero makes one that has expired.
export async function confirmLink(
  email: string,
  lastsSeconds?: number,
  opens = "/welcome"
) {
  const secret = process.env.BETTER_AUTH_SECRET

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not set. Run with `bun run test:e2e`."
    )
  }

  const token = await createEmailVerificationToken(
    secret,
    email,
    undefined,
    lastsSeconds
  )

  return `/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(opens)}`
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

export async function signIn(
  page: Page,
  email: string,
  opens: string | RegExp = "Your projects"
) {
  await page.goto("/sign-in")
  await fillSignIn(page, email, PASSWORD)
  await expect(
    page.getByRole("heading", { name: opens, level: 1 })
  ).toBeVisible({ timeout: 30_000 })
}

export function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )
}

type Leader = { id: string }

export const asPerson = (database: Database, person: { id: string }) => ({
  database,
  actor: person.id,
  transport: createFakeTransport(),
})

// A date that is always ahead, whenever the tests run.
export const NEXT_YEAR = new Date().getUTCFullYear() + 1

// A project this student leads, in a workspace of its own. It may take any
// route, as in the stages to come. The team is independent, so IMHOGEN confirms
// its supervisor.
export async function makeProject(
  leader: Leader,
  form: Partial<ProjectForm> = {}
) {
  const title = form.title ?? `Peeler ${randomUUID().slice(0, 8)}`
  const workspace = await makeWorkspace(leader.id, `${title} Team`)

  const { projectId } = await withDatabase((database) =>
    createProject({
      ctx: asPerson(database, leader),
      input: {
        workspaceId: workspace.id,
        form: {
          problemStatement:
            "Design and test a safe, high-throughput cassava peeling machine.",
          academicLevel: "final_year_capstone",
          defenceDate: `${NEXT_YEAR}-11-15`,
          durationWeeks: "16",
          output: "machine",
          researchFirst: "no",
          teamKind: "independent",
          group: "",
          ...form,
          title,
        },
      },
      open: serviceTracks,
    })
  )

  return { id: projectId, title, workspace, path: projectPath(projectId) }
}

export type Person = { id: string; name: string; email: string }

// Invites them as the leader would. They have not answered.
export async function inviteTo(
  projectId: string,
  leader: Leader,
  { name, email }: Pick<Person, "name" | "email">,
  as: "student" | "supervisor" | "observer"
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)
    const input = { projectId, name, email }

    if (as === "student") {
      await inviteStudent({ ctx, input: { ...input, roles: ["DE"] } })
    } else if (as === "supervisor") {
      await inviteSupervisor({
        ctx,
        input: { ...input, title: "Senior Lecturer" },
      })
    } else {
      await inviteObserver({ ctx, input: { ...input, kind: "observer" } })
    }
  })
}

// The same, and they accepted.
export async function joinProject(
  projectId: string,
  leader: Leader,
  person: Person,
  as: "student" | "supervisor" | "observer"
) {
  await inviteTo(projectId, leader, person, as)
  await withDatabase(async (database) => {
    const ctx = asPerson(database, person)
    const [invitation] = await listMyInvitations(ctx)

    await acceptInvitation({ ctx, input: { invitationId: invitation!.id } })
  })
}

// IMHOGEN's staff confirm the supervisor who waits.
export async function confirmSupervisorOf(projectId: string, staff: string) {
  await withDatabase(async (database) => {
    const [request] = await database
      .select({ id: supervisorRequests.id })
      .from(supervisorRequests)
      .where(eq(supervisorRequests.projectId, projectId))

    await decideRequest({
      ctx: asPerson(database, { id: staff }),
      input: { requestId: request!.id, decision: "confirm" },
    })
  })
}

// The leader proposes the calendar on the dates the app works out.
export async function proposeFor(
  projectId: string,
  leader: Leader,
  track: ServiceTrack = "AC-PD"
) {
  await withDatabase(async (database) => {
    const { phases } = routes[track]
    const start = `${NEXT_YEAR}-08-02`
    const { open } = await calendarsOf(database, projectId)

    const dates = proposedDates({
      start,
      defence: `${NEXT_YEAR}-11-15`,
      phases: phases.length,
    })

    await proposeCalendar({
      ctx: asPerson(database, leader),
      input: {
        projectId,
        seen: open && { calendarId: open.id, revision: open.revision },
        form: {
          startDate: start,
          dates: Object.fromEntries(
            phases.map(({ number }, index) => [number, dates[index]!])
          ),
        },
      },
    })
  })
}

// A new process line whose P3, the sample's, is approved, so that P4 is open. `writer` is
// its leader, as the samples name who fills in a screen.
export async function makeLineWithFlow() {
  const [leader, analyst, supervisor, staff] = await Promise.all([
    makePerson("Efua Ansah"),
    makePerson("Mawuli Tetteh"),
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Ama Owusu", { setUp: false }),
  ])

  await makeStaff(staff.email)

  const project = await makeProject(leader, { output: "new_line" })
  const flow = { projectId: project.id, workbook: "03C" as const }

  const writer = {
    name: leader.name,
    email: leader.email,
    details: {
      persona: "student" as const,
      university: "KNUST",
      department: "Mechanical Engineering",
      phone: "+233200000000",
    },
  }

  await joinProject(project.id, leader, analyst, "student")
  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)
  await withDatabase(async (database) => {
    const leads = asPerson(database, leader)

    await changeRoles({
      ctx: leads,
      input: {
        projectId: project.id,
        personId: analyst.id,
        roles: ["AN", "DE"],
      },
    })
    await database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const inside = {
        transaction,
        actor: supervisor.id,
        projectId: project.id,
      }

      const now = new Date()

      await openPhase(inside, { workbook: "03C", now })
    })

    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: linePhaseRecords(writer),
      },
      async () => leader.id
    )

    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: leads,
        input: { ...flow, item, isChecked: true },
      })
    }

    for (const [person, role] of [
      [leader, "PL"],
      [analyst, "DE"],
      [analyst, "AN"],
    ] as const) {
      const ctx = asPerson(database, person)
      const { version } = await readPhase({ ctx, input: flow })

      await signPhase({ ctx, input: { ...flow, role, version, comment: "" } })
    }

    await submitPhase({ ctx: leads, input: flow })

    const ctx = asPerson(database, supervisor)
    const flowPhase = await readPhase({ ctx, input: flow })

    await approvePhase({
      ctx,
      input: { ...flow, submissionId: flowPhase.waitingId! },
    })
  })

  return { project, leader, analyst, supervisor, writer }
}

// The same with the sheet's machines and datasheets on P4, approved. Three of the
// machines are custom.
export async function makeApprovedLine() {
  const { writer, ...line } = await makeLineWithFlow()
  const { project, leader, analyst, supervisor } = line
  const at = { projectId: project.id, workbook: "03D" as const }

  await withDatabase(async (database) => {
    const leads = asPerson(database, leader)
    const ctx = asPerson(database, supervisor)

    for (const entry of sampleSiteSupplyLimits) {
      await changeLimit({
        ctx,
        input: { projectId: project.id, ...entry },
      })
    }

    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: equipmentPhaseRecords(writer),
      },
      async () => leader.id
    )

    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: leads,
        input: { ...at, item, isChecked: true },
      })
    }

    for (const [person, role] of [
      [leader, "PL"],
      [analyst, "DE"],
      [analyst, "AN"],
    ] as const) {
      const signerCtx = asPerson(database, person)
      const { version } = await readPhase({ ctx: signerCtx, input: at })

      await signPhase({
        ctx: signerCtx,
        input: { ...at, role, version, comment: "" },
      })
    }

    await submitPhase({ ctx: leads, input: at })

    const { waitingId } = await readPhase({ ctx, input: at })

    await approvePhase({ ctx, input: { ...at, submissionId: waitingId! } })
  })

  return line
}

// A project whose first phase has just opened, with its leader, who is a
// student, and its confirmed supervisor.
export async function makeReadyProject(form: Partial<ProjectForm> = {}) {
  const [leader, supervisor, staff] = await Promise.all([
    makePerson("Esi Mansah"),
    makePerson("Dr. K. Mensah-Bonsu", { persona: "lecturer" }),
    makePerson("Ama Owusu", { setUp: false }),
  ])

  await makeStaff(staff.email)

  const project = await makeProject(leader, form)

  await joinProject(project.id, leader, supervisor, "supervisor")
  await confirmSupervisorOf(project.id, staff.id)
  await proposeFor(
    project.id,
    leader,
    form.output === "research" ? "AC-RD" : "AC-PD"
  )
  await withDatabase(async (database) => {
    const { open } = await calendarsOf(database, project.id)

    await agreeCalendar({
      ctx: asPerson(database, supervisor),
      input: {
        projectId: project.id,
        seen: { calendarId: open!.id, revision: open!.revision },
      },
    })
  })

  return { project, leader, supervisor, staff }
}

// The first phase of a ready project, filled in with everything that may be
// signed. The leader is PL and DE, and `analyst` is AN.
export async function makeCompletePhase() {
  const made = await makeReadyProject()
  const { project, leader, supervisor } = made
  const analyst = await makePerson("Abena Darkoa")

  await putOnPlan(project.workspace.id, "capstone_pro")
  await joinProject(project.id, leader, analyst, "student")
  await withDatabase(async (database) => {
    const lead = asPerson(database, leader)

    await changeRoles({
      ctx: lead,
      input: { projectId: project.id, personId: leader.id, roles: ["DE"] },
    })
    await changeRoles({
      ctx: lead,
      input: { projectId: project.id, personId: analyst.id, roles: ["AN"] },
    })

    for (const { toolId, values } of seededScreens[0]!.records) {
      await saveScreen({
        ctx: lead,
        input: { projectId: project.id, toolId, values },
      })
    }

    for (const [limit, value] of [
      ["budget_cap", "4200"],
      ["max_dry_mass", "65"],
    ] as const) {
      await changeLimit({
        ctx: asPerson(database, supervisor),
        input: { projectId: project.id, limit, value, reason: "Agreed" },
      })
    }

    for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
      await tickRelease({
        ctx: lead,
        input: {
          projectId: project.id,
          workbook: "02A",
          item,
          isChecked: true,
        },
      })
    }
  })

  return { ...made, analyst }
}

// The same, signed by both, so either may submit it.
export async function makeSignedPhase() {
  const made = await makeCompletePhase()
  const { project, leader, analyst } = made
  const at = { projectId: project.id, workbook: "02A" }

  await withDatabase(async (database) => {
    for (const [person, role] of [
      [leader, "PL"],
      [leader, "DE"],
      [analyst, "AN"],
    ] as const) {
      const ctx = asPerson(database, person)
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }
  })

  return made
}

// The same, submitted by the leader.
export async function makeSubmittedPhase() {
  const made = await makeSignedPhase()
  const { project, leader } = made

  await withDatabase((database) =>
    submitPhase({
      ctx: asPerson(database, leader),
      input: { projectId: project.id, workbook: "02A" },
    })
  )

  return made
}

// The chosen supervisor did not answer in time, as the hourly job saves it. Only this
// project's: the job itself would go through those of the other tests too.
export async function leaveUnanswered(projectId: string) {
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)
      await chooseUnanswered(
        transaction,
        (await openReplacementOf(transaction, projectId))!,
        new Date()
      )
    })
  )
}

// The same, approved by the supervisor, so the next phase is open.
export async function makeApprovedPhase() {
  const made = await makeSubmittedPhase()

  await approveFirstPhase(made)

  return made
}

type FirstPhase = { project: { id: string }; supervisor: Person }

export async function approveFirstPhase(
  { project, supervisor }: FirstPhase,
  workbook = "02A"
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, supervisor)
    const at = { projectId: project.id, workbook }
    const { waitingId } = await readPhase({ ctx, input: at })

    await approvePhase({ ctx, input: { ...at, submissionId: waitingId! } })
  })
}

const SPEC_SCREEN: string = MASTER_SPEC

// Asks to change the approved first phase, as the page's dialog does.
export async function askToChange(
  project: { id: string },
  person: Person,
  reason: string,
  { workbook = "02A", screen = SPEC_SCREEN } = {}
) {
  await withDatabase((database) =>
    askForChange({
      ctx: asPerson(database, person),
      input: {
        projectId: project.id,
        workbook,
        reason,
        screens: [screen],
        affectedIds: "",
      },
    })
  )
}

// The supervisor approves the request that waits.
export async function reopenFirstPhase(
  { project, supervisor }: FirstPhase,
  workbook = "02A"
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, supervisor)

    const { changes } = await readPhase({
      ctx,
      input: { projectId: project.id, workbook },
    })

    await approveChange({
      ctx,
      input: { projectId: project.id, requestId: changes[0]!.id },
    })
  })
}

// The phase of the parts list open, as if the ones before it were approved, for
// what only its sample screen has: files, a total and limits.
export async function openPartsPhase(projectId: string) {
  const now = new Date()

  await withDatabase(async (database) => {
    await database.insert(projectPhases).values([
      ...(["02B", "02C", "02D"] as const).map((workbook) => ({
        projectId,
        workbook,
        state: "approved" as const,
        openedAt: now,
        approvedAt: now,
      })),
      { projectId, workbook: "02E", openedAt: now },
    ])

    await database.insert(toolRecords).values({
      projectId,
      toolId: FEA_RESULTS,
      state: "locked",
      payload: sampleFeaHotspotsPayload,
    })
  })
}

// A project with that phase open and nothing filled in.
export async function makePartsPhase() {
  const made = await makeReadyProject()

  await putPhaseIn(made.project.id, "approved")
  await openPartsPhase(made.project.id)

  return made
}

// The same, with every 02E screen, the release list and both limits, signed and
// submitted.
export async function makeSubmittedParts() {
  const made = await makePartsPhase()
  const { project, leader, supervisor } = made
  const at = { projectId: project.id, workbook: "02E" }

  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)

    await changeRoles({
      ctx,
      input: {
        projectId: project.id,
        personId: leader.id,
        roles: ["DE", "CA"],
      },
    })

    for (const [toolId, values] of samplePartsPhase()) {
      await saveScreen({
        ctx,
        input: { projectId: project.id, toolId, values },
      })
    }

    for (const [limit, value] of [
      ["budget_cap", "4200"],
      ["max_dry_mass", "65"],
    ] as const) {
      await changeLimit({
        ctx: asPerson(database, supervisor),
        input: { projectId: project.id, limit, value, reason: "Agreed" },
      })
    }

    for (const { id: item } of gateOf("02E").releases) {
      await tickRelease({ ctx, input: { ...at, item, isChecked: true } })
    }

    for (const role of ["PL", "DE", "CA"] as const) {
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }

    await submitPhase({ ctx, input: at })
  })

  return made
}

// Puts someone on the project in a role that no invitation of an independent team
// gives, such as a mentor.
export async function joinAs(projectId: string, personId: string, role: Role) {
  await withDatabase((database) =>
    database.insert(personProjectRoles).values({ projectId, personId, role })
  )
}

// A comment on one row of a screen, as the row's panel sends it.
export async function writeOnRow(
  project: { id: string },
  person: Person,
  toolId: string,
  field: string,
  key: string,
  body: string
) {
  const record = await recordOf(project.id, toolId)

  await withDatabase((database) =>
    addComment({
      ctx: asPerson(database, person),
      input: { recordId: record!.id, body, row: { field, key } },
    })
  )
}

// A comment on a whole screen, as the box under its sheet sends it.
export async function writeOnScreen(
  project: { id: string },
  person: Person,
  toolId: string,
  body: string
) {
  const record = await recordOf(project.id, toolId)

  await withDatabase((database) =>
    addComment({
      ctx: asPerson(database, person),
      input: { recordId: record!.id, body },
    })
  )
}

// Puts the phase in a state without what leads there: every phase the project has, or one.
export async function putPhaseIn(
  projectId: string,
  state: PhaseState,
  workbook?: Workbook
) {
  await withDatabase((database) =>
    database
      .update(projectPhases)
      .set({ state, approvedAt: state === "approved" ? new Date() : null })
      .where(
        and(
          eq(projectPhases.projectId, projectId),
          workbook ? eq(projectPhases.workbook, workbook) : undefined
        )
      )
  )
}

// Saves a screen that has no record yet, as this student.
export async function saveAs(
  person: Leader,
  projectId: string,
  toolId: string,
  values: JsonObject
) {
  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, person),
      input: { projectId, toolId, values },
    })
  )
}

export async function recordOf(projectId: string, toolId: string) {
  return withDatabase(async (database) => {
    const [record] = await database
      .select({
        id: toolRecords.id,
        payload: toolRecords.payload,
        updatedAt: toolRecords.updatedAt,
      })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, toolId)
        )
      )

    return record
  })
}

// Puts these answers in a record beside its others, whatever state its phase is in.
export async function setAnswers(
  projectId: string,
  toolId: string,
  answers: JsonObject
) {
  const record = await recordOf(projectId, toolId)

  await withDatabase((database) =>
    database
      .update(toolRecords)
      .set({ payload: { ...record!.payload, ...answers } })
      .where(eq(toolRecords.id, record!.id))
  )

  return record!.id
}

// Sets or clears Quote or Data Sheet on the first part of P6.1 Master BOM.
export async function setPartDocument(projectId: string, document: string) {
  const record = await recordOf(projectId, MASTER_BOM)

  await withDatabase((database) =>
    database
      .update(toolRecords)
      .set({ payload: partWithDocument(record!.payload, document) })
      .where(eq(toolRecords.id, record!.id))
  )

  return record!.id
}

// As the storage's callback saves one.
export async function addUpload(
  personId: string,
  projectId: string,
  file: { key: string; name: string; contentType: string }
) {
  return withDatabase(async (database) => {
    const [added] = await database
      .insert(files)
      .values({
        ...file,
        storage: "uploadthing",
        size: 2048,
        uploadedBy: personId,
        projectId,
      })
      .returning({ id: files.id, name: files.name })

    return added!
  })
}

type ReviewedPhase = Awaited<ReturnType<typeof makeSignedPhase>>

// Signs a phase that is complete, submits it and has it approved.
export async function takeThrough(
  { project, leader, supervisor, analyst }: ReviewedPhase,
  workbook: "02A" | "02B"
) {
  await withDatabase(async (database) => {
    const at = { projectId: project.id, workbook }

    for (const { id: item, isChecked } of (
      await readPhase({ ctx: asPerson(database, leader), input: at })
    ).releases) {
      if (!isChecked) {
        await tickRelease({
          ctx: asPerson(database, leader),
          input: { ...at, item, isChecked: true },
        })
      }
    }

    for (const [person, role] of [
      [leader, "PL"],
      [leader, "DE"],
      [analyst, "AN"],
    ] as const) {
      const ctx = asPerson(database, person)
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }

    await submitPhase({ ctx: asPerson(database, leader), input: at })

    const ctx = asPerson(database, supervisor)
    const { waitingId } = await readPhase({ ctx, input: at })

    await approvePhase({ ctx, input: { ...at, submissionId: waitingId! } })
  })
}

// Changes the objective of the approved first phase, and has it approved again.
export async function changeObjective(made: ReviewedPhase, objective: string) {
  const { project, leader } = made

  await askToChange(project, leader, "The mill needs more.")
  await reopenFirstPhase(made)

  const brief = await recordOf(project.id, "02A-P1.1")

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId: "02A-P1.1",
        values: { ...brief!.payload, primaryObjective: objective },
        expectedUpdatedAt: brief!.updatedAt,
      },
    })
  )
  await takeThrough(made, "02A")
}

// A project whose second phase is open, with its six screens filled in from the
// sheet and every risk settled.
export async function makeConceptPhase() {
  const made = await makeApprovedPhase()
  const { project, leader } = made

  await withDatabase((database) =>
    fillScreens(
      database,
      {
        projectId: project.id,
        // Its drawings are files of its own.
        requestId: project.id,
        records: settledNextScreens,
      },
      async () => leader.id
    )
  )

  return made
}

// A project whose approved second phase used the objective, which changed since.
export async function makeMarkedPhase() {
  const made = await makeConceptPhase()

  await takeThrough(made, "02B")
  await changeObjective(made, "Deliver >=180 kg/hr.")

  return made
}

// Says what was checked, as the page's dialog does.
export async function answerLastMark(
  project: { id: string },
  person: Person,
  reason: string
) {
  await withDatabase(async (database) => {
    const ctx = asPerson(database, person)
    const projectId = project.id

    const { marks } = await readPhase({
      ctx,
      input: { projectId, workbook: "02B" },
    })

    await answerMark({
      ctx,
      input: { projectId, markId: marks.open.at(-1)!.id, reason },
    })
  })
}

// The first phase of a research project approved with no submission, so its field
// investigation is open.
export async function openFieldInvestigation({
  project,
  supervisor,
}: Pick<
  Awaited<ReturnType<typeof makeReadyProject>>,
  "project" | "supervisor"
>) {
  await withDatabase((database) =>
    database.transaction(async (transaction) => {
      await lockProject(transaction, project.id)

      const by = { transaction, actor: supervisor.id, projectId: project.id }
      const now = new Date()

      await movePhase(by, {
        workbook: "04A",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04B", now })
    })
  )
}

// A research project whose feasibility phase is open. The phases before it are approved
// with no submission. The leader holds every role that signs.
export async function openFeasibility() {
  const made = await makeReadyProject({
    output: "research",
    researchFirst: "",
  })

  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await changeRoles({
      ctx: asPerson(database, leader),
      input: { projectId, personId: leader.id, roles: ["DE", "AN"] },
    })
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: supervisor.id, projectId }
      const now = new Date()

      for (const [workbook, next] of [
        ["04A", "04B"],
        ["04B", "04C"],
        ["04C", "04D"],
        ["04D", "04E"],
      ] as const) {
        await movePhase(by, { workbook, from: "open", to: "approved", now })
        await openPhase(by, { workbook: next, now })
      }
    })
  })

  return made
}

// The same with every screen filled in to go with this verdict, and in review.
export async function makeFeasibilityReview(verdict: string) {
  const made = await openFeasibility()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    const ctx = asPerson(database, leader)
    const at = { projectId, workbook: "04E" } as const

    if (verdict === "Feasible" || verdict === "Conditionally Feasible") {
      await changeLimit({
        ctx: asPerson(database, supervisor),
        input: {
          projectId,
          limit: "capex_ceiling",
          value: "265000",
          reason: "The most the cooperative can finance.",
        },
      })
    }

    for (const screen of feasibilityAnswers(
      verdict,
      "Only three usable drying runs."
    )) {
      await saveScreen({ ctx, input: { projectId, ...screen } })
    }

    for (const { id } of gateOf(at.workbook).releases) {
      await tickRelease({ ctx, input: { ...at, item: id, isChecked: true } })
    }

    for (const role of ["PL", "DE", "AN"] as const) {
      const { version } = await readPhase({ ctx, input: at })

      await signPhase({ ctx, input: { ...at, role, version, comment: "" } })
    }

    await submitPhase({ ctx, input: at })
  })

  return made
}
