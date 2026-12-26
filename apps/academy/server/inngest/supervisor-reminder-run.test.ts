import { InngestTestEngine } from "@inngest/test"
import { createFakeTransport, type FakeTransport } from "@imhogen/engine/email"
import { systemActor } from "@imhogen/engine/system"
import { and, asc, eq } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import type { Database } from "@/db"
import {
  emailLog,
  notifications,
  people,
  personCompanyRoles,
  personProjectRoles,
  projects,
  supervisorContacts,
  supervisorGroups,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { decideRequest } from "@/server/supervisors/decide-request"
import type { FollowUpSummary } from "@/server/supervisors/follow-up-requests"
import { withdrawRequest } from "@/server/supervisors/withdraw-request"

import { functions } from "./functions"
import { createSupervisorReminderRun } from "./supervisor-reminder-run"

const database = createTestDatabase()

const AKUA = "department.contact@university.example"

// A contact with no account.
const NO_ACCOUNT = "second.contact@university.example"

const REMINDER = "Reminder: confirm a supervisor for Peeler"

const MONDAY = "2027-01-04T10:00:00Z"

const NOTHING = { reminded: 0, moved: 0, failed: [] }

const REMINDED = { ...NOTHING, reminded: 1 }

const MOVED = { ...NOTHING, moved: 1 }

let transport: FakeTransport

let lead: string

let ama: string

let akua: string

let group: string

let requestId: string

async function addPerson(name: string, email: string) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified: true })
    .returning()

  return person!.id
}

async function addContact(email: string) {
  await database.insert(supervisorContacts).values({
    groupId: group,
    email,
    name: `Contact ${email}`,
    position: "department_contact",
    howChecked: "Called the department office",
    addedBy: ama,
  })
}

const removeContact = (email: string) =>
  database
    .update(supervisorContacts)
    .set({ removedBy: ama, removedAt: new Date() })
    .where(eq(supervisorContacts.email, email))

async function ask(name: string, askedAt = MONDAY) {
  const [project] = await database
    .insert(projects)
    .values({ name, requestId: name, serviceTrack: "AC-PD" })
    .returning()

  await database
    .insert(personProjectRoles)
    .values({ projectId: project!.id, personId: lead, role: "PL" })

  return askForSupervisor({
    // What asking sends is not what these tests look at.
    ctx: { database, actor: lead, transport: createFakeTransport() },
    input: {
      projectId: project!.id,
      teamKind: "university_course",
      groupId: group,
      name: "Dr. Efua Quaye",
      email: "efua.quaye@university.example",
    },
    now: new Date(askedAt),
  })
}

const execute = (at: string, from: () => Database = () => database) =>
  new InngestTestEngine({
    function: createSupervisorReminderRun({
      database: from,
      transport,
      now: () => new Date(at),
    }),
  }).execute()

// Runs the job on a day of January 2027.
async function run(day: number, time = "09:00") {
  const at = `2027-01-${String(day).padStart(2, "0")}T${time}:00Z`
  const { result, error } = await execute(at)

  expect(error).toBeUndefined()

  // SAFETY: the job returns followUpRequests' summary.
  return result as FollowUpSummary
}

async function requestOf(id = requestId) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, id))

  return request!
}

const remindersOf = (personId: string) =>
  database
    .select({
      title: notifications.title,
      text: notifications.text,
      path: notifications.path,
    })
    .from(notifications)
    .where(
      and(
        eq(notifications.personId, personId),
        eq(notifications.kind, "supervisor_reminder")
      )
    )
    .orderBy(asc(notifications.createdAt))

const sent = () => transport.sent.map(({ to, subject }) => [to, subject])

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport = createFakeTransport()

  lead = await addPerson("Kwaku Boateng", "student.lead@university.example")
  ama = await addPerson("Ama Owusu", "ops@imhogen.example")
  akua = await addPerson("Prof. Akua Sarpong", AKUA)
  await database
    .insert(personCompanyRoles)
    .values({ personId: ama, role: "IMHOGEN" })

  const [made] = await database
    .insert(supervisorGroups)
    .values({
      kind: "department",
      university: "KNUST",
      department: "Mechanical",
      emailDomains: ["university.example"],
      createdBy: ama,
    })
    .returning()

  group = made!.id
  await addContact(AKUA)
  requestId = (await ask("Peeler")).id
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await database.pool.end()
})

describe("supervisor-reminder-run", () => {
  it("is served, runs every hour, one run at a time, and is tried again three times", () => {
    const served = functions.find((fn) => fn.id() === "supervisor-reminder-run")

    expect(served!.opts).toMatchObject({
      triggers: [{ cron: "0 * * * *" }],
      concurrency: { limit: 1 },
      retries: 3,
    })
  })

  it("fails with an error that quotes nobody", async () => {
    const { error } = await execute("2027-01-06T09:00:00Z", () => {
      throw new Error(`Could not read ${AKUA}`)
    })

    expect(error).toMatchObject({ message: "The supervisor reminders failed" })
    expect(JSON.stringify(error)).not.toContain(AKUA)
  })
})

describe("a request asked on Mon 4 Jan 2027", () => {
  it.each([
    // The day, the count before, what the run did, the count after.
    ["0 days", 4, 0, NOTHING, 0],
    ["1 day", 5, 0, NOTHING, 0],
    ["2 days", 6, 0, REMINDED, 1],
    ["2 days, reminded", 6, 1, NOTHING, 1],
    ["3 days", 7, 0, REMINDED, 1],
    ["3 days, reminded", 7, 1, NOTHING, 1],
    ["4 days, never reminded", 8, 0, REMINDED, 2],
    ["4 days, reminded once", 8, 1, REMINDED, 2],
    ["4 days, reminded twice", 8, 2, NOTHING, 2],
    ["5 days, never reminded", 11, 0, MOVED, 0],
    ["5 days", 11, 2, MOVED, 2],
    ["6 days", 12, 2, MOVED, 2],
  ])("after %s", async (_waited, day, before, summary, after) => {
    await database
      .update(supervisorRequests)
      .set({ remindersSent: before })
      .where(eq(supervisorRequests.id, requestId))

    expect(await run(day)).toEqual(summary)

    const isMoved = summary === MOVED

    expect(await requestOf()).toMatchObject({
      remindersSent: after,
      waitsFor: isMoved ? "imhogen" : "contact",
      imhogenReason: isMoved ? "no_answer" : null,
    })
    expect(await remindersOf(akua)).toHaveLength(summary.reminded)
    expect(sent()).toEqual([
      ...(summary === REMINDED ? [[AKUA, REMINDER]] : []),
      ...(isMoved
        ? [["ops@imhogen.example", "Confirm a supervisor for Peeler"]]
        : []),
    ])
  })

  it("goes through its days as the issue lists them", async () => {
    expect(await run(6, "08:00")).toEqual(NOTHING)
    expect(await run(6, "09:00")).toEqual(REMINDED)
    expect(await run(6, "10:00")).toEqual(NOTHING)
    expect(await run(8)).toEqual(REMINDED)
    expect(await run(9)).toEqual(NOTHING)
    expect((await requestOf()).waitsFor).toBe("contact")
    expect(await run(11, "08:00")).toEqual(NOTHING)
    expect(await run(11)).toEqual(MOVED)
    expect(await run(11, "10:00")).toEqual(NOTHING)

    expect(await remindersOf(akua)).toEqual([
      {
        title: REMINDER,
        text: "Dr. Efua Quaye has waited 2 working days",
        path: "/supervisors",
      },
      {
        title: REMINDER,
        text: "Dr. Efua Quaye has waited 4 working days",
        path: "/supervisors",
      },
    ])
    expect(await requestOf()).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_answer",
      movedAt: new Date("2027-01-11T09:00:00Z"),
    })

    const told = await database
      .select({ title: notifications.title, text: notifications.text })
      .from(notifications)
      .where(eq(notifications.personId, ama))

    expect(told).toEqual([
      {
        title: "Confirm a supervisor for Peeler",
        text: "No answer in 5 working days",
      },
    ])
    expect(sent()).toEqual([
      [AKUA, REMINDER],
      [AKUA, REMINDER],
      ["ops@imhogen.example", "Confirm a supervisor for Peeler"],
    ])

    const log = await database
      .select()
      .from(supervisorLog)
      .where(eq(supervisorLog.requestId, requestId))
      .orderBy(asc(supervisorLog.createdAt))

    expect(log.slice(1)).toMatchObject([
      {
        action: "request_reminded",
        actorId: systemActor,
        oldValue: { remindersSent: 0 },
        newValue: { remindersSent: 1 },
      },
      { action: "request_reminded", newValue: { remindersSent: 2 } },
      { action: "request_moved", actorId: systemActor },
    ])
  })

  it("does not reach IMHOGEN on a Saturday or Sunday, however long it waited", async () => {
    expect(await run(16)).toEqual(NOTHING)
    expect(await run(17)).toEqual(NOTHING)
    expect((await requestOf()).waitsFor).toBe("contact")
  })

  it("sends one reminder and one email when the job runs twice in the same hour", async () => {
    await run(6, "09:00")
    await run(6, "09:30")

    expect(await remindersOf(akua)).toHaveLength(1)
    expect(sent()).toEqual([[AKUA, REMINDER]])
  })

  it("sends one reminder when two runs work at once", async () => {
    const summaries = await Promise.all([run(6), run(6)])

    expect(
      summaries.map(({ reminded }) => reminded).toSorted((a, b) => a - b)
    ).toEqual([0, 1])
    expect(await remindersOf(akua)).toHaveLength(1)
    expect(sent()).toHaveLength(1)
  })

  it("gets one reminder in all when the first run comes after 4 working days", async () => {
    expect(await run(8, "09:00")).toEqual(REMINDED)
    expect(await run(8, "10:00")).toEqual(NOTHING)

    expect(await remindersOf(akua)).toHaveLength(1)
    expect(sent()).toHaveLength(1)
    expect((await requestOf()).remindersSent).toBe(2)
  })

  it("is left alone once it was withdrawn", async () => {
    await withdrawRequest({
      ctx: { database, actor: lead, transport },
      input: { requestId },
    })

    const before = await requestOf()

    expect(await run(6)).toEqual(NOTHING)
    expect(await run(11)).toEqual(NOTHING)
    expect(await requestOf()).toEqual(before)
  })

  it("is left alone once it was decided", async () => {
    await decideRequest({
      ctx: { database, actor: akua, transport },
      input: { requestId, decision: "refuse", reason: "Not known here" },
    })
    transport.sent.length = 0

    const before = await requestOf()

    expect(await run(6)).toEqual(NOTHING)
    expect(await run(11)).toEqual(NOTHING)
    expect(await requestOf()).toEqual(before)
    expect(sent()).toEqual([])
  })

  it("is left alone when it is withdrawn while the run waits for it", async () => {
    let running: Promise<FollowUpSummary> | undefined

    await database.transaction(async (transaction) => {
      await transaction
        .update(supervisorRequests)
        .set({ status: "withdrawn" })
        .where(eq(supervisorRequests.id, requestId))

      running = run(6)

      // Until the run has listed the request and waits for its lock.
      await vi.waitFor(async () => {
        const { rows } = await database.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
        )

        expect(rows).toHaveLength(1)
      })
    })

    expect(await running).toEqual(NOTHING)
    expect(await requestOf()).toMatchObject({
      status: "withdrawn",
      remindersSent: 0,
    })
    expect(sent()).toEqual([])
  })
})

describe("who is reminded", () => {
  it("is every contact who may decide, by email only without an account", async () => {
    await addContact(NO_ACCOUNT)
    await run(6)

    expect(sent()).toEqual([
      [AKUA, REMINDER],
      [NO_ACCOUNT, REMINDER],
    ])

    const bells = await database
      .select({ personId: notifications.personId })
      .from(notifications)
      .where(eq(notifications.kind, "supervisor_reminder"))

    expect(bells).toEqual([{ personId: akua }])

    // One key for each request, reminder and person.
    const contacts = await database
      .select({ id: supervisorContacts.id })
      .from(supervisorContacts)

    const keys = await database
      .select({ key: emailLog.key })
      .from(emailLog)
      .where(eq(emailLog.kind, "supervisor_reminder"))

    expect(keys.map(({ key }) => key).toSorted()).toEqual(
      contacts
        .map(({ id }) => `supervisor-${requestId}-reminder-1-${id}`)
        .toSorted()
    )
  })

  it("is not a contact on the team, or the supervisor", async () => {
    await addContact(NO_ACCOUNT)
    await addContact("efua.quaye@university.example")

    const { projectId } = await requestOf()

    await database
      .insert(personProjectRoles)
      .values({ projectId, personId: akua, role: "Observer" })

    expect(await run(6)).toEqual(REMINDED)
    expect(await remindersOf(akua)).toEqual([])
    expect(sent()).toEqual([[NO_ACCOUNT, REMINDER]])
  })
})

describe("a request no contact may decide any more", () => {
  it("goes to IMHOGEN on the day it was asked when its only contact was removed", async () => {
    await removeContact(AKUA)

    expect(await run(4, "08:00")).toEqual(NOTHING)
    expect(await run(4, "11:00")).toEqual(MOVED)
    expect(await requestOf()).toMatchObject({
      waitsFor: "imhogen",
      imhogenReason: "no_contact",
    })
    expect(sent()).toEqual([
      ["ops@imhogen.example", "Confirm a supervisor for Peeler"],
    ])
  })

  it("says No contact and not No answer, also after 5 working days", async () => {
    await removeContact(AKUA)
    await run(11)

    expect((await requestOf()).imhogenReason).toBe("no_contact")
  })

  it("goes to IMHOGEN when its only contact joined the team", async () => {
    const { projectId } = await requestOf()

    await database
      .insert(personProjectRoles)
      .values({ projectId, personId: akua, role: "Observer" })

    expect(await run(5)).toEqual(MOVED)
    expect((await requestOf()).imhogenReason).toBe("contact_on_team")
    expect(await remindersOf(akua)).toEqual([])
  })
})

describe("a request that fails", () => {
  // Makes the database refuse any notification about this project.
  async function refusing<T>(projectId: string, work: () => Promise<T>) {
    await database.pool.query(
      `ALTER TABLE notifications ADD CONSTRAINT refused_here
       CHECK (project_id <> '${projectId}') NOT VALID`
    )

    try {
      return await work()
    } finally {
      await database.pool.query(
        "ALTER TABLE notifications DROP CONSTRAINT refused_here"
      )
    }
  }

  it("is reported by its id, does not stop the next one, and is tried again", async () => {
    const next = await ask("Dryer", "2027-01-04T11:00:00Z")
    const { projectId } = await requestOf()
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})

    expect(await refusing(projectId, () => run(6))).toEqual({
      reminded: 1,
      moved: 0,
      failed: [requestId],
    })
    // The kind of error, 23514 for a refused check, and nothing it quotes.
    expect(logged.mock.calls).toEqual([
      [`Supervisor request ${requestId} failed: 23514`],
    ])
    // Nothing of it was saved, the count included.
    expect((await requestOf()).remindersSent).toBe(0)
    expect((await requestOf(next.id)).remindersSent).toBe(1)
    expect(sent()).toEqual([[AKUA, "Reminder: confirm a supervisor for Dryer"]])

    expect(await run(6, "10:00")).toEqual(REMINDED)
    expect((await requestOf()).remindersSent).toBe(1)
  })

  it("logs an email that could not be sent without the address", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})

    // An address the email service cannot take: the engine's error quotes it.
    await addContact("not-an-address")
    await removeContact(AKUA)

    expect(await run(6)).toEqual(REMINDED)
    expect(logged).toHaveBeenCalledOnce()

    const line = logged.mock.calls[0]!.map(String).join(" ")

    expect(line).toContain(`supervisor-${requestId}-reminder-1-`)
    expect(line).not.toContain("not-an-address")
  })
})
