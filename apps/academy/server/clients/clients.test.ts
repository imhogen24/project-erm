import { EngineError } from "@imhogen/engine/errors"
import { sendRecordFile } from "@imhogen/engine/files/send-record-file"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { systemActor } from "@imhogen/engine/system"
import { hashPassword } from "better-auth/crypto"
import { and, asc, eq } from "drizzle-orm"
import { NextRequest } from "next/server"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  accounts,
  auditLog,
  notifications,
  people,
  personProjectRoles,
  projectClients,
  projectInvitations,
  projects,
  toolRecords,
  workspaceMembers,
} from "@/db/schema"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import "@/lib/tools"
import { isSetUp } from "@/server/accounts/is-set-up"
import { savePersonDetails } from "@/server/accounts/save-person-details"
import { createAuth } from "@/server/auth/auth"
import { createProxy } from "@/server/auth/protect"
import { screenDataFile } from "@/server/data/screen-data"
import { createMinutes } from "@/server/minutes/create-minutes"
import { listMinutes } from "@/server/minutes/read-minutes"
import { minutesPdf } from "@/server/pdf/minutes-pdf"
import { screenPdf } from "@/server/pdf/screen-pdf"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { screenOfRecord } from "@/server/phases/screen-of-record"
import { createReviewWorld } from "@/server/phases/testing"
import {
  acceptInvitation,
  declineInvitation,
} from "@/server/projects/answer-invitation"
import { closeProject } from "@/server/projects/close-project"
import {
  inviteCoSupervisor,
  inviteObserver,
  inviteStudent,
  sendAgain,
  withdrawInvitation,
} from "@/server/projects/invite"
import { readTeam } from "@/server/projects/read-team"
import { startPathOf } from "@/server/projects/start-path"
import { createWorld, NOW } from "@/server/projects/testing"
import { openProject } from "@/server/projects/with-project"
import { addStaff } from "@/server/staff/staff"
import { readProjectWork } from "@/server/work/read-work"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { inviteClient } from "./invite-client"
import { maySkipSetUp } from "./may-skip-set-up"
import { openAsClient } from "./open-as-client"
import { listSharedProjects, readClientProject } from "./read-shared"
import { removeClient } from "./remove-client"

const world = createWorld()

const { database, ctx } = world

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3001",
})

const proxy = createProxy(auth, database)

async function setPlan(
  workspaceId: string,
  plan: "academy_free" | "capstone_pro" | "studio_ai",
  endsOn: string | null = null
) {
  await setWorkspacePlan({
    ctx: { database, actor: systemActor },
    input: { workspaceId, plan, endsOn },
  })
}

async function clientAuditOf(projectId: string) {
  return database
    .select({
      actorId: auditLog.actorId,
      field: auditLog.field,
      recordId: auditLog.recordId,
      oldValue: auditLog.oldValue,
      newValue: auditLog.newValue,
    })
    .from(auditLog)
    .where(and(eq(auditLog.projectId, projectId), eq(auditLog.field, "client")))
    .orderBy(asc(auditLog.createdAt), asc(auditLog.id))
}

async function signInCookie(email: string, password = "correct-horse-battery") {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  await database
    .insert(accounts)
    .values({
      personId: person!.id,
      accountId: person!.id,
      providerId: "credential",
      password: await hashPassword(password),
    })
    .onConflictDoNothing()

  const { headers } = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  })

  return headers
    .getSetCookie()
    .map((each) => each.split(";")[0])
    .join("; ")
}

async function proxyRedirect(path: string, cookie: string) {
  const response = await proxy(
    new NextRequest(`http://localhost:3001${path}`, { headers: { cookie } })
  )

  const location = response.headers.get("location")

  if (!location) {
    return null
  }

  const { pathname, search } = new URL(location)

  return pathname + search
}

const started = world.once(async () => {
  const who = await world.setUp()
  const workspaceId = who.workspace
  const leader = who.kwaku
  const student = who.esi
  const supervisor = who.lecturer

  await setPlan(workspaceId, "studio_ai")

  const projectId = await world.start(leader, workspaceId)

  await world.join(projectId, leader, student, ["DE"])
  await world.makeReady(projectId, leader, supervisor)

  const observer = await world.addPerson(
    "Efua Observer",
    "observer@example.com",
    "lecturer"
  )

  await inviteObserver({
    ctx: ctx(leader),
    input: {
      projectId,
      name: "Efua Observer",
      email: "observer@example.com",
      kind: "observer",
    },
    now: NOW,
  })
  await world.accept(projectId, observer, NOW)

  const client = await world.addPerson("Kwabena Darko", "client@example.com")

  const stranger = await world.addPerson(
    "Stranger Person",
    "stranger@example.com",
    "lecturer"
  )

  const staff = await world.addPerson(
    "Staff Person",
    "staff@imhogen.example"
  )

  await addStaff(database, "staff@imhogen.example")

  return {
    workspaceId,
    projectId,
    leader,
    student,
    supervisor,
    observer,
    client,
    stranger,
    staff,
  }
})

let team: Awaited<ReturnType<typeof started>>

beforeEach(async () => {
  team = await started()
})

afterAll(async () => {
  await database.pool.end()
})

describe("project_clients database constraints", () => {
  it("allows one active row per project and person, requires both removedBy and removedAt, and allows re-adding after removal", async () => {
    const { projectId, client, leader } = team

    const [first] = await database
      .insert(projectClients)
      .values({ projectId, personId: client, addedAt: NOW })
      .returning()

    await expect(
      database
        .insert(projectClients)
        .values({ projectId, personId: client, addedAt: NOW })
    ).rejects.toThrow()

    await expect(
      database
        .update(projectClients)
        .set({ removedBy: leader })
        .where(eq(projectClients.id, first!.id))
    ).rejects.toThrow()

    await expect(
      database
        .update(projectClients)
        .set({ removedAt: NOW })
        .where(eq(projectClients.id, first!.id))
    ).rejects.toThrow()

    await database
      .update(projectClients)
      .set({ removedBy: leader, removedAt: NOW })
      .where(eq(projectClients.id, first!.id))

    const [second] = await database
      .insert(projectClients)
      .values({ projectId, personId: client, addedAt: NOW })
      .returning()

    expect(second?.id).not.toBe(first?.id)
  })
})

describe("inviting, accepting, declining, withdrawing and removing a client", () => {
  it("follows plan, role, uniqueness, rate-limit, email link, bell and audit rules", async () => {
    const { workspaceId, projectId, leader, student, supervisor, observer, client } =
      team

    // Capstone Pro refuses inviting a client with the plan's sentence.
    await setPlan(workspaceId, "capstone_pro")
    await expect(
      inviteClient({
        ctx: ctx(leader),
        input: { projectId, name: "Kwabena Darko", email: "client@example.com" },
        now: NOW,
      })
    ).rejects.toThrow("Capstone Pro does not include the client portal.")

    // Back on Studio AI.
    await setPlan(workspaceId, "studio_ai")

    // Non-leader is refused.
    for (const other of [student, supervisor, observer]) {
      await expect(
        inviteClient({
          ctx: ctx(other),
          input: {
            projectId,
            name: "Kwabena Darko",
            email: "client@example.com",
          },
          now: NOW,
        })
      ).rejects.toThrow("Only the Project Lead can do this.")
    }

    // Cannot invite someone already on the project (student, supervisor, observer).
    for (const memberId of [leader, student, supervisor, observer]) {
      const member = await world.emailOf(memberId)

      await expect(
        inviteClient({
          ctx: ctx(leader),
          input: { projectId, name: member.name, email: member.email },
          now: NOW,
        })
      ).rejects.toThrow("This person is on the project or invited already.")
    }

    // Inviting someone with NO account links to /sign-up with no ?as= parameter.
    world.transport().sent.length = 0
    await inviteClient({
      ctx: ctx(leader),
      input: {
        projectId,
        name: "Brand New Client",
        email: "new.client@example.com",
      },
      now: NOW,
    })

    const newEmail = world
      .transport()
      .sent.find(({ to }) => to === "new.client@example.com")

    expect(newEmail?.text).toContain("as a client.")
    expect(newEmail?.text).toMatch(/\/sign-up(?:\s|$)/)
    expect(newEmail?.text).not.toContain("?as=")

    // Withdraw that pending invitation writes an audit line.
    const pendingNew = await world.invitationOf(
      projectId,
      "new.client@example.com"
    )

    await withdrawInvitation({
      ctx: ctx(leader),
      input: { projectId, invitationId: pendingNew.id },
      now: NOW,
    })

    // Invite an existing un-set-up account (Kwabena Darko).
    await inviteClient({
      ctx: ctx(leader),
      input: {
        projectId,
        name: "Kwabena Darko",
        email: "client@example.com",
      },
      now: NOW,
    })

    const pending = await world.invitationOf(projectId, "client@example.com")

    // Same-day sendAgain refused.
    await expect(
      sendAgain({
        ctx: ctx(leader),
        input: { projectId, invitationId: pending.id },
        now: NOW,
      })
    ).rejects.toThrow("This was sent today already.")

    // Next-day sendAgain works while plan includes clientPortal.
    const nextDay = new Date("2026-12-11T09:00:00Z")

    await sendAgain({
      ctx: ctx(leader),
      input: { projectId, invitationId: pending.id },
      now: nextDay,
    })

    // After Studio AI ends, sendAgain and accept are refused.
    await setPlan(workspaceId, "studio_ai", "2020-01-01")

    const dayAfter = new Date("2026-12-12T09:00:00Z")

    await expect(
      sendAgain({
        ctx: ctx(leader),
        input: { projectId, invitationId: pending.id },
        now: dayAfter,
      })
    ).rejects.toThrow("Academy Free does not include the client portal.")

    await expect(
      acceptInvitation({
        ctx: ctx(client),
        input: { invitationId: pending.id },
        now: dayAfter,
      })
    ).rejects.toThrow("Academy Free does not include the client portal.")

    // Restore Studio AI, accept WITHOUT a profile (isSetUp is false).
    await setPlan(workspaceId, "studio_ai", null)
    expect(await isSetUp({ ctx: ctx(client) })).toBe(false)

    const accepted = await acceptInvitation({
      ctx: ctx(client),
      input: { invitationId: pending.id },
      now: dayAfter,
    })

    expect(accepted).toEqual({
      projectId,
      hasReview: false,
      isClient: true,
    })

    // Client gets NO project role and NO workspace membership.
    expect(
      await database
        .select()
        .from(personProjectRoles)
        .where(eq(personProjectRoles.personId, client))
    ).toEqual([])
    expect(
      await database
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.personId, client))
    ).toEqual([])

    // Leader got the acceptance bell line.
    const leaderNotes = await database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.personId, leader),
          eq(notifications.kind, "invitation_answered")
        )
      )

    expect(
      leaderNotes.some((n) => n.title.includes("Kwabena Darko accepted"))
    ).toBe(true)

    // Cannot invite an active client again as client, observer, co-supervisor, or student.
    await expect(
      inviteClient({
        ctx: ctx(leader),
        input: { projectId, name: "Kwabena Darko", email: "client@example.com" },
        now: dayAfter,
      })
    ).rejects.toThrow("This person is on the project or invited already.")

    await expect(
      inviteObserver({
        ctx: ctx(leader),
        input: {
          projectId,
          name: "Kwabena Darko",
          email: "client@example.com",
          kind: "observer",
        },
        now: dayAfter,
      })
    ).rejects.toThrow("This person is on the project or invited already.")

    await expect(
      inviteStudent({
        ctx: ctx(leader),
        input: {
          projectId,
          name: "Kwabena Darko",
          email: "client@example.com",
          roles: ["TE"],
        },
        now: dayAfter,
      })
    ).rejects.toThrow("This person is on the project or invited already.")

    await expect(
      inviteCoSupervisor({
        ctx: ctx(leader),
        input: {
          projectId,
          name: "Kwabena Darko",
          email: "client@example.com",
          title: "Advisor",
        },
        now: dayAfter,
      })
    ).rejects.toThrow("This person is on the project or invited already.")

    // Observer sees clients without email addresses; leader sees emails.
    const observerTeam = await readTeam({
      ctx: ctx(observer),
      input: { projectId },
    })

    expect(observerTeam.clients.rows).toMatchObject([
      { name: "Kwabena Darko", status: "accepted", email: undefined },
    ])
    expect(observerTeam.clients.mayInvite).toBe(false)
    expect(observerTeam.clients.mayRemove).toBe(false)

    // When Studio AI ends, existing client STILL reads and leader can STILL remove.
    await setPlan(workspaceId, "studio_ai", "2020-01-01")
    expect(
      (await readClientProject({ ctx: ctx(client), input: { projectId } })).title
    ).toBe("Peeler")

    await removeClient({
      ctx: ctx(leader),
      input: { projectId, personId: client },
      now: dayAfter,
    })

    // Access lost immediately, row kept with removedBy and removedAt, bell sent.
    await expect(
      openAsClient({ ctx: ctx(client), input: { projectId } })
    ).rejects.toThrow("Page not found")
    expect(await listSharedProjects({ ctx: ctx(client) })).toEqual([])

    const [keptRow] = await database
      .select()
      .from(projectClients)
      .where(
        and(
          eq(projectClients.projectId, projectId),
          eq(projectClients.personId, client)
        )
      )

    expect(keptRow?.removedBy).toBe(leader)
    expect(keptRow?.removedAt).toEqual(dayAfter)

    const removedBell = await database
      .select()
      .from(notifications)
      .where(eq(notifications.personId, client))

    expect(removedBell).toContainEqual(
      expect.objectContaining({
        title: "You can no longer read Peeler",
        path: "/shared",
      })
    )

    // Re-inviting after removal works on Studio AI, and declining writes an audit line.
    await setPlan(workspaceId, "studio_ai", null)
    await inviteClient({
      ctx: ctx(leader),
      input: { projectId, name: "Kwabena Darko", email: "client@example.com" },
      now: dayAfter,
    })

    const secondInvite = await world.invitationOf(
      projectId,
      "client@example.com"
    )

    await declineInvitation({
      ctx: ctx(client),
      input: { invitationId: secondInvite.id },
      now: dayAfter,
    })

    // Audit log recorded all five steps with field "client" and recordId null.
    const trail = await clientAuditOf(projectId)

    expect(trail.every((row) => row.recordId === null)).toBe(true)
    expect(trail.map((row) => row.newValue)).toMatchObject([
      { status: "invited" },
      { status: "withdrawn" },
      { status: "invited" },
      { status: "accepted" },
      { status: "removed" },
      { status: "invited" },
      { status: "declined" },
    ])
  })

  it("refuses accepting a non-client invitation without a profile, and checks both directions on accept", async () => {
    const { projectId, leader, client } = team

    // Un-set-up person invited as observer is refused on accept.
    await inviteObserver({
      ctx: ctx(leader),
      input: {
        projectId,
        name: "Kwabena Darko",
        email: "client@example.com",
        kind: "observer",
      },
      now: NOW,
    })

    const obsInvite = await world.invitationOf(projectId, "client@example.com")

    await expect(
      acceptInvitation({
        ctx: ctx(client),
        input: { invitationId: obsInvite.id },
        now: NOW,
      })
    ).rejects.toThrow("Set up your account first.")

    // Even after setting up a profile, if they become an active client meanwhile,
    // accepting the observer invitation is refused by assertHoldsNothing.
    await savePersonDetails({
      ctx: ctx(client),
      input: {
        persona: "lecturer",
        phone: "+233249999001",
        university: "KNUST",
        department: "Mechanical",
      },
    })
    await database
      .insert(projectClients)
      .values({ projectId, personId: client, addedAt: NOW })

    await expect(
      acceptInvitation({
        ctx: ctx(client),
        input: { invitationId: obsInvite.id },
        now: NOW,
      })
    ).rejects.toThrow("This person is on the project or invited already.")
  })

  it("allows removing a client on a closed and on a finished project, and ends waiting invitations on close", async () => {
    const { projectId, leader, client } = team

    await inviteClient({
      ctx: ctx(leader),
      input: { projectId, name: "Kwabena Darko", email: "client@example.com" },
      now: NOW,
    })
    await world.accept(projectId, client, NOW)

    await inviteClient({
      ctx: ctx(leader),
      input: { projectId, name: "Waiting Client", email: "wait@example.com" },
      now: NOW,
    })

    await closeProject({
      ctx: ctx(leader),
      input: { projectId, reason: "Finished early" },
      now: NOW,
    })

    // Waiting client invitation was ended by closing the project.
    const waitRow = await world.invitationOf(projectId, "wait@example.com")

    expect(waitRow.status).toBe("withdrawn")

    // Client can still read closed project and sees status "closed".
    expect(
      (await readClientProject({ ctx: ctx(client), input: { projectId } }))
        .status
    ).toBe("closed")

    // Leader can still remove the client on the closed project.
    await removeClient({
      ctx: ctx(leader),
      input: { projectId, personId: client },
      now: NOW,
    })
    await expect(
      openAsClient({ ctx: ctx(client), input: { projectId } })
    ).rejects.toThrow("Page not found")

    // Also works on a finished (completed) project.
    await database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, projectId))
    await database
      .insert(projectClients)
      .values({ projectId, personId: client, addedAt: NOW })

    await removeClient({
      ctx: ctx(leader),
      input: { projectId, personId: client },
      now: NOW,
    })
    await expect(
      openAsClient({ ctx: ctx(client), input: { projectId } })
    ).rejects.toThrow("Page not found")
  })
})

describe("gate, access isolation and no leakage of internal states", () => {
  it("refuses everyone but the active client on openAsClient, and refuses a client (even with a lecturer account) on every team server function", async () => {
    const reviews = createReviewWorld()

    try {
      const ready = await reviews.setUp()
      const projectId = ready.id
      const workspaceId = ready.workspace
      const leader = ready.kwaku
      const supervisor = ready.lecturer
      const student = ready.esi

      await setPlan(workspaceId, "studio_ai")

      // Approve P1 as version 1, then reopen for a change with an unsubmitted draft.
      await reviews.submitted(ready)
      await reviews.approve(ready, supervisor, {
        now: new Date("2027-01-11T10:00:00Z"),
      })

      await askForChange({
        ctx: reviews.ctx(leader),
        input: {
          projectId,
          workbook: "02A",
          reason: "Secret internal change reason",
          screens: [DESIGN_BRIEF],
          affectedIds: "DS-014",
        },
        now: new Date("2027-01-12T10:00:00Z"),
      })

      const requestId = await reviews.requestId(ready)

      await approveChange({
        ctx: reviews.ctx(supervisor),
        input: { projectId, requestId: requestId! },
        now: new Date("2027-01-13T10:00:00Z"),
      })

      const [briefRecord] = await reviews.database
        .select()
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, projectId),
            eq(toolRecords.toolId, DESIGN_BRIEF)
          )
        )

      await saveScreen({
        ctx: reviews.ctx(leader),
        input: {
          projectId,
          toolId: DESIGN_BRIEF,
          values: {
            ...briefRecord!.payload,
            primaryObjective: "UNSUBMITTED DRAFT 180 KG/HR",
          },
          expectedUpdatedAt: briefRecord!.updatedAt,
        },
      })

      // Create minutes on the project so minutes endpoints have a real ID.
      const minutes = await createMinutes({
        ctx: reviews.ctx(leader),
        input: {
          projectId,
          workbook: "02B",
          form: "MIN_BLANK_PAD",
          title: "Internal Sync",
        },
      })

      // Create a client who ALSO has a lecturer account set up.
      const lecturerClient = await reviews.addPerson(
        "Dr. Client Lecturer",
        "client.lecturer@example.com",
        "lecturer"
      )

      await inviteClient({
        ctx: reviews.ctx(leader),
        input: {
          projectId,
          name: "Dr. Client Lecturer",
          email: "client.lecturer@example.com",
        },
        now: NOW,
      })

      const [inv] = await reviews.database
        .select()
        .from(projectInvitations)
        .where(
          and(
            eq(projectInvitations.projectId, projectId),
            eq(projectInvitations.email, "client.lecturer@example.com")
          )
        )

      await acceptInvitation({
        ctx: reviews.ctx(lecturerClient),
        input: { invitationId: inv!.id },
        now: NOW,
      })

      // 1. openAsClient refuses leader, student, supervisor, non-UUID.
      for (const actor of [leader, student, supervisor]) {
        await expect(
          openAsClient({
            ctx: { database: reviews.database, actor },
            input: { projectId },
          })
        ).rejects.toThrow("Page not found")
      }

      await expect(
        openAsClient({
          ctx: { database: reviews.database, actor: lecturerClient },
          input: { projectId: "not-a-uuid" },
        })
      ).rejects.toThrow("Page not found")

      // 2. readClientProject leaks NO internal states, drafts or reasons.
      const shown = await readClientProject({
        ctx: { database: reviews.database, actor: lecturerClient },
        input: { projectId },
      })

      expect(Object.keys(shown).toSorted()).toEqual([
        "code",
        "finishedOn",
        "hasThesis",
        "id",
        "leader",
        "phases",
        "route",
        "status",
        "supervisor",
        "title",
      ])
      expect(shown.phases[0]).toEqual({
        sn: 1,
        workbook: "02A",
        name: "P1 Brief and specifications",
        state: "approved",
        version: 1,
        approvedOn: "2027-01-11",
        canOpen: true,
      })
      expect(shown.phases[1]?.state).toBe("not_approved")

      const serialized = JSON.stringify(shown)

      expect(serialized).not.toContain("open_for_change")
      expect(serialized).not.toContain("in_review")
      expect(serialized).not.toContain("sent_back")
      expect(serialized).not.toContain("Secret internal change reason")
      expect(serialized).not.toContain("UNSUBMITTED DRAFT")

      // 3. NONE of the team server functions answer this client (even with a lecturer profile).
      const asClient = { database: reviews.database, actor: lecturerClient }

      await expect(
        openProject({ ctx: asClient, input: { projectId } })
      ).rejects.toThrow(EngineError)
      await expect(
        readTeam({ ctx: asClient, input: { projectId } })
      ).rejects.toThrow(EngineError)
      await expect(
        readProjectWork({ ctx: asClient, input: { projectId } })
      ).rejects.toThrow(EngineError)
      await expect(
        readPhase({ ctx: asClient, input: { projectId, workbook: "02A" } })
      ).rejects.toThrow(EngineError)
      await expect(
        screenOfRecord({
          ctx: asClient,
          input: { recordId: briefRecord!.id },
        })
      ).rejects.toThrow(EngineError)
      await expect(
        getRecordScreen(
          reviews.database,
          lecturerClient,
          projectId,
          DESIGN_BRIEF
        )
      ).rejects.toThrow(PermissionDeniedError)
      await expect(
        listMinutes({ ctx: asClient, input: { projectId } })
      ).rejects.toThrow(EngineError)
      await expect(
        minutesPdf({ ctx: asClient, input: { minutesId: minutes.id } })
      ).rejects.toThrow(EngineError)
      await expect(
        screenPdf({ ctx: asClient, input: { recordId: briefRecord!.id } })
      ).rejects.toThrow(EngineError)
      await expect(
        screenDataFile({ ctx: asClient, input: { recordId: briefRecord!.id } })
      ).rejects.toThrow(EngineError)

      await expect(
        sendRecordFile({
          ctx: asClient,
          input: {
            request: new NextRequest(
              `http://localhost:3001/api/files/${briefRecord!.id}?ref=missing`
            ),
            recordId: briefRecord!.id,
          },
        })
      ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404")
    } finally {
      await reviews.database.pool.end()
    }
  }, 60_000)
})

describe("skipping set-up, proxy rules and startPathOf", () => {
  it("lets a client skip set-up only on client routes, sends auth pages to /, and requires set-up when another invite waits", async () => {
    const { projectId, leader, client, student, supervisor } = team

    // Before being invited as a client: cannot skip set-up.
    expect(await maySkipSetUp(database, client)).toBe(false)

    await inviteClient({
      ctx: ctx(leader),
      input: { projectId, name: "Kwabena Darko", email: "client@example.com" },
      now: NOW,
    })

    // Waiting client invitation -> maySkipSetUp is true, startPathOf goes to /invitations.
    expect(await maySkipSetUp(database, client)).toBe(true)
    expect(await startPathOf({ database, actor: client })).toBe("/invitations")

    const cookie = await signInCookie("client@example.com")

    // Allowed client routes and /welcome stay open.
    for (const path of [
      "/",
      "/invitations",
      "/shared",
      `/shared/${projectId}`,
      `/api/shared/${projectId}/pdf`,
      "/welcome",
      "/verify-email?token=other",
    ]) {
      expect(await proxyRedirect(path, cookie)).toBeNull()
    }

    // Signed-in client opening /sign-up, /sign-in or /verify-email without a token goes to /.
    for (const path of [
      "/sign-up",
      "/sign-in",
      "/verify-email",
      "/forgot-password",
      "/reset-password",
    ]) {
      expect(await proxyRedirect(path, cookie)).toBe("/")
    }

    // Every other route sends them to /welcome.
    for (const path of [
      "/projects",
      `/projects/${projectId}`,
      `/projects/${projectId}/team`,
      "/inbox",
      "/reviews",
    ]) {
      expect(await proxyRedirect(path, cookie)).toBe("/welcome")
    }

    // After accepting -> startPathOf goes to /shared.
    await world.accept(projectId, client, NOW)
    expect(await startPathOf({ database, actor: client })).toBe("/shared")

    // After being removed (had a client invite once, nothing now) -> startPathOf still goes to /shared.
    await removeClient({
      ctx: ctx(leader),
      input: { projectId, personId: client },
      now: NOW,
    })
    expect(await startPathOf({ database, actor: client })).toBe("/shared")

    // If another kind of invitation also waits, they must set up their account first.
    await inviteObserver({
      ctx: ctx(leader),
      input: {
        projectId,
        name: "Kwabena Darko",
        email: "client@example.com",
        kind: "observer",
      },
      now: NOW,
    })
    expect(await maySkipSetUp(database, client)).toBe(false)
    expect(await proxyRedirect("/", cookie)).toBe("/welcome")

    // A student in a workspace or a supervisor on a project keeps their own start path.
    expect(await startPathOf({ database, actor: student })).toMatch(/^\/w\//)
    expect(await startPathOf({ database, actor: supervisor })).toBe("/projects")
  })
})
