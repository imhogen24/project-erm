import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  notifications,
  projectInvitations,
  supervisorContacts,
  supervisorListPeople,
} from "@/db/schema"
import { env } from "@/env"
import type { ReplacementForm } from "@/lib/replacement-fields"
import { listReviews } from "@/server/phases/read-reviews"
import { refused } from "@/server/phases/testing"
import { inviteObserver } from "@/server/projects/invite"
import { closeProject } from "@/server/projects/close-project"
import { EFUA, LECTURER, NOW } from "@/server/projects/testing"

import { askForSupervisor } from "./ask-for-supervisor"
import { createReplacementWorld, typed, type ReplacingTeam } from "./testing"

const world = createReplacementWorld()

const { database, ctx } = world

let team: ReplacingTeam

beforeEach(async () => {
  team = await world.setUp()
  await world.quiet()
})

afterAll(async () => {
  await database.pool.end()
})

const NOT_FOUND = "Page not found"

const CHANGED = "The supervisor was already changed. Reload the page."

const STUDENT =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const YAA = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const AKUA = "department.contact@university.example"

const makeContact = (groupId: string, email: string) =>
  database.insert(supervisorContacts).values({
    groupId,
    name: "Another contact",
    email,
    position: "department_contact",
    howChecked: "Called them",
    addedBy: team.ama,
  })

// Everything a refused step must leave as it was.
const everything = async () => ({
  requests: await world.requestsOf(team.id),
  roles: await world.rolesOf(team.id, team.lecturer),
  replacements: await world.replacementsOf(team),
  lines: (
    await database.pool.query("SELECT id FROM supervisor_log ORDER BY id")
  ).rows,
  invitations: await database.select().from(projectInvitations),
  lists: await database.select().from(supervisorListPeople),
  bell: await database.select().from(notifications),
  calendar: await world.openCalendar(team.id),
  emails: world.sent(),
})

const refusal = async (
  actor: string,
  form?: ReplacementForm,
  options?: Parameters<typeof world.replace>[3]
) => {
  const before = await everything()
  const message = await refused(world.replace(team, actor, form, options))

  expect(await everything()).toEqual(before)

  return message
}

describe("replacing a supervisor", () => {
  it("ends the old one's place at once and invites the new one, confirmed", async () => {
    await world.replace(team, team.akua)

    expect(await world.rolesOf(team.id, team.lecturer)).toEqual([])
    expect(await world.requestsOf(team.id)).toMatchObject([
      { status: "withdrawn", supervisorEmail: LECTURER.email },
      {
        status: "confirmed",
        supervisorEmail: EFUA.email,
        askedBy: team.akua,
        decidedBy: team.akua,
        teamKind: "university_course",
        groupId: team.mechanical,
        waitsFor: null,
      },
    ])
    expect(await world.invitationOf(team.id, EFUA.email)).toMatchObject({
      kind: "supervisor",
      status: "pending",
      title: EFUA.title,
      invitedBy: team.akua,
    })
    expect(await world.replacementsOf(team)).toMatchObject([
      {
        reason: "has_left",
        details: "She moved to another university.",
        openedBy: team.akua,
        status: "invited",
        endedAt: null,
      },
    ])
  })

  it("closes every page to the old one, whose unread lines about it are read", async () => {
    await world.submitted(team)
    await world.replace(team, team.akua)

    expect(await refused(world.view(team, team.lecturer))).toBe(NOT_FOUND)
    expect(await refused(listReviews({ ctx: ctx(team.lecturer) }))).toBe(
      NOT_FOUND
    )
    expect(await refused(world.approve(team, team.lecturer))).toBe(NOT_FOUND)
    expect(
      await database
        .select({ kind: notifications.kind })
        .from(notifications)
        .where(
          and(
            eq(notifications.personId, team.lecturer),
            isNull(notifications.readAt)
          )
        )
    ).toEqual([{ kind: "supervision_ended" }])
  })

  it("picks someone on the group's list, with the title the list has", async () => {
    const [entry] = await database
      .insert(supervisorListPeople)
      .values({
        ...EFUA,
        phone: "+233501234567",
        groupId: team.mechanical,
        addedBy: team.ama,
      })
      .returning()

    await world.replace(
      team,
      team.akua,
      typed({ name: "", email: "", title: "" }, { person: entry!.id })
    )

    expect((await world.requestsOf(team.id))[1]).toMatchObject({
      supervisorName: EFUA.name,
      supervisorPhone: "+233501234567",
    })
    expect(await world.invitationOf(team.id, EFUA.email)).toMatchObject({
      title: EFUA.title,
    })
  })

  it("makes a proposed calendar a draft, and leaves the agreed one", async () => {
    await world.propose(team.id, team.kwaku)
    await world.replace(team, team.akua)

    expect((await world.openCalendar(team.id))!.status).toBe("draft")
    expect(
      (await database.query.projectCalendars.findMany()).map(
        ({ status }) => status
      )
    ).toContain("agreed")
  })

  it("puts who a contact chose on the list, and settles the group's other requests for them", async () => {
    const other = await world.start(
      team.kofi,
      await world.addWorkspace(team.kofi)
    )

    await askForSupervisor({
      ctx: ctx(team.kofi),
      input: {
        projectId: other,
        teamKind: "university_course",
        groupId: team.mechanical,
        name: EFUA.name,
        email: EFUA.email,
      },
    })
    expect((await world.requestsOf(other))[0]!.status).toBe("waiting")

    await world.replace(team, team.akua)

    expect(await world.listedEmails()).toEqual([LECTURER.email, EFUA.email])
    expect((await world.requestsOf(other))[0]!.status).toBe("confirmed")
  })

  it("puts nobody on a list when IMHOGEN chooses, and asks nothing about the staff", async () => {
    await world.replace(team, team.ama, typed(YAA))

    expect(await world.listedEmails()).toEqual([LECTURER.email])
  })

  it("can be done again once the new one is in place", async () => {
    await world.replace(team, team.akua)
    await world.accept(team.id, team.efua)
    await world.replace(team, team.ama, typed(YAA))

    expect(
      (await world.replacementsOf(team)).map(({ status }) => status).toSorted()
    ).toEqual(["done", "invited"])
  })
})

describe("choosing someone else", () => {
  it("ends the invitation of the one before, without a reason, in the same replacement", async () => {
    await world.replace(team, team.akua)
    await world.quiet()
    await world.replace(team, team.ama, typed(YAA, { reason: "", details: "" }))

    expect((await world.invitationOf(team.id, EFUA.email)).status).toBe(
      "withdrawn"
    )
    expect(await world.replacementsOf(team)).toMatchObject([
      { reason: "has_left", status: "invited" },
    ])
    // Never accepted, so nobody told her she had it.
    expect(await world.bellOf(team.efua)).toEqual([])
    expect(world.sent()).toEqual([
      [
        "student.lead@university.example",
        `${YAA.name} was asked to supervise Peeler in place of ${LECTURER.name}`,
      ],
      [YAA.email, "Ama Owusu invites you to Peeler"],
    ])
  })

  it("emails again when the same person is chosen a second time", async () => {
    await world.replace(team, team.akua)
    await world.decline(team, team.efua)
    await world.quiet()
    await world.replace(team, team.akua)

    expect(world.sent().map(([to]) => to)).toEqual([
      "student.lead@university.example",
      EFUA.email,
    ])
  })

  it("may ask the one before again, once somebody declined", async () => {
    await world.replace(team, team.akua)
    await world.decline(team, team.efua)
    await world.quiet()
    await world.replace(team, team.akua, typed(LECTURER))

    expect(await world.bellOf(team.kwaku)).toMatchObject([
      { title: `${LECTURER.name} was asked to supervise Peeler` },
    ])
  })
})

describe("who may not replace a supervisor", () => {
  it("anyone but a contact of the team's group and IMHOGEN's staff", async () => {
    const other = await world.addPerson(
      "Other contact",
      "other@university.example",
      "lecturer"
    )

    await makeContact(team.association, "other@university.example")
    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        ...(await world.emailOf(other)),
        kind: "observer",
      },
      now: NOW,
    })

    for (const actor of [
      other,
      team.kwaku,
      team.esi,
      team.lecturer,
      team.efua,
    ]) {
      expect(await refusal(actor)).toBe(NOT_FOUND)
    }

    await world.accept(team.id, other)
    expect(await refusal(other)).toBe(NOT_FOUND)
  })

  it("a contact, or staff, who is on the team or supervises it", async () => {
    await makeContact(team.mechanical, "design.lead@university.example")
    await makeContact(team.mechanical, LECTURER.email)
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, 'Observer')",
      [team.ama, team.id]
    )

    for (const actor of [team.esi, team.lecturer, team.ama]) {
      expect(await refusal(actor)).toBe(NOT_FOUND)
    }
  })

  it("a contact who was removed", async () => {
    await database
      .update(supervisorContacts)
      .set({ removedAt: new Date(), removedBy: team.ama })

    expect(await refusal(team.akua)).toBe(NOT_FOUND)
  })

  it("a contact, on an independent team", async () => {
    const yaa = await world.addPerson(YAA.name, YAA.email, "lecturer")
    const slicer = await world.anotherTeam(team, { ...YAA, id: yaa })

    expect(await refused(world.replace(slicer, team.akua))).toBe(NOT_FOUND)
    await world.replace(slicer, team.ama)
  })

  it("nobody before the first phase opened", async () => {
    const id = await world.start(team.kofi, await world.addWorkspace(team.kofi))

    await world.inviteLecturer(id, team.kofi)

    expect(await refused(world.replace({ id }, team.ama))).toBe(NOT_FOUND)
  })
})

describe("what is refused, with nothing changed", () => {
  const none = { name: "", email: "", title: "" }

  it("a form with nothing in it names every missing answer", async () => {
    const error = await world
      .replace(
        team,
        team.akua,
        typed(none, { reason: "", details: " ", person: "" })
      )
      .catch((thrown: Error) => thrown)

    expect(error).toMatchObject({
      cause: {
        issues: [
          { path: ["reason"], message: "Choose a reason." },
          { path: ["details"], message: "Say what happened." },
          { path: ["person"], message: "Choose the new supervisor." },
        ],
      },
    })
  })

  it("a reason only the app gives, and a text that is too long", async () => {
    expect(
      await refusal(team.akua, typed(EFUA, { reason: "cannot_supervise" }))
    ).toBe("Choose a reason.")
    expect(
      await refusal(team.akua, typed(EFUA, { details: "x".repeat(501) }))
    ).toBe("Use at most 500 characters.")
  })

  it("someone else with a name, email, phone or title missing or wrong", async () => {
    for (const [wrong, message] of [
      [{ name: "Ef" }, "Enter the supervisor's full name."],
      [{ email: "efua" }, "Enter a full email address."],
      [{ title: "" }, "Enter their title."],
      [
        { phone: "024 123" },
        "Enter the number with its country code, such as +233 24 123 4567.",
      ],
    ] as const) {
      expect(await refusal(team.akua, typed(EFUA, wrong))).toBe(message)
    }
  })

  it("someone who is no longer on the list", async () => {
    const [entry] = await database.select().from(supervisorListPeople)

    await world.replace(team, team.akua)
    await database
      .update(supervisorListPeople)
      .set({ removedAt: new Date(), removedBy: team.ama })

    expect(await refusal(team.akua, typed(none, { person: entry!.id }))).toBe(
      "Choose the new supervisor."
    )
  })

  it("a student, by email or phone", async () => {
    expect(
      await refusal(
        team.akua,
        typed({ ...EFUA, email: "student.lead@university.example" })
      )
    ).toBe(STUDENT)
    expect(
      await refusal(team.akua, typed(EFUA, { phone: "+233 24 100 0001" }))
    ).toBe(STUDENT)
  })

  it("the one who chooses, at any address of their inbox", async () => {
    for (const email of [AKUA, "department.contact+x@university.example"]) {
      expect(await refusal(team.akua, typed({ ...EFUA, email }))).toBe(
        "You cannot choose yourself."
      )
    }
  })

  it("the present supervisor, and the one already chosen", async () => {
    const already = "This person is already this project's supervisor."

    expect(await refusal(team.akua, typed(LECTURER))).toBe(already)

    await world.replace(team, team.akua)

    expect(await refusal(team.akua, typed(EFUA))).toBe(
      "This person was already invited and can still accept."
    )
  })

  it("someone who observes the project or is invited to", async () => {
    await inviteObserver({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        name: EFUA.name,
        email: EFUA.email,
        kind: "observer",
      },
      now: NOW,
    })

    const here = "This person is on the project or invited already."

    expect(await refusal(team.akua)).toBe(here)

    await world.accept(team.id, team.efua)

    expect(await refusal(team.akua)).toBe(here)
  })

  it("another email than the department's, until the contact says they are on its staff", async () => {
    expect(await refusal(team.akua, typed(YAA))).toBe(
      "Confirm that this person is on the department's staff."
    )

    await world.replace(team, team.akua, typed(YAA, { isOnStaff: true }))
  })

  it("a page that showed another supervisor, or no replacement", async () => {
    const before = await world.seen(team.id)

    await world.replace(team, team.akua)

    expect(await refusal(team.ama, typed(YAA), { as: before })).toBe(CHANGED)

    const waiting = await world.seen(team.id)

    // Accepted meanwhile: replacing them now needs a reason.
    await world.accept(team.id, team.efua)
    expect(await refusal(team.ama, typed(YAA), { as: waiting })).toBe(CHANGED)
  })

  it("the 21st invitation of the day, after everything else was done", async () => {
    await database.insert(projectInvitations).values(
      Array.from({ length: 20 }, (_, index) => ({
        projectId: team.id,
        name: "Somebody",
        email: `somebody${index}@x.example`,
        kind: "observer" as const,
        status: "withdrawn" as const,
        invitedBy: team.akua,
        lastSentBy: team.akua,
        lastSentAt: NOW,
        answeredBy: team.akua,
        answeredAt: NOW,
      }))
    )

    expect(await refusal(team.akua)).toBe(
      "You have sent 20 invitations today. Try again tomorrow."
    )
    // The old supervisor still decides.
    expect((await world.seenBy(team, team.lecturer)).supervisor?.name).toBe(
      LECTURER.name
    )
  })

  it("a project that was closed", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })

    expect(await refusal(team.akua)).toBe("This project is closed.")
  })
})

describe("who is told of a replacement", () => {
  it("the old supervisor's email leads to their projects, not to the website", async () => {
    await world.replace(team, team.akua)

    const email = ctx(team.akua).transport.sent.find(
      ({ subject }) => subject === "You no longer supervise Peeler"
    )

    const address = new URL("/projects", env.BETTER_AUTH_URL).href

    expect(email?.to).toBe(LECTURER.email)
    expect(email?.text.endsWith(`Open Academy: ${address}`)).toBe(true)
    expect(email?.html).toContain(`href="${address}"`)
  })

  const title = `${EFUA.name} was asked to supervise Peeler in place of ${LECTURER.name}`

  it("the old supervisor, the students and the new supervisor, and never why", async () => {
    await world.replace(team, team.akua)

    expect(await world.bellOf(team.lecturer)).toEqual([
      {
        kind: "supervision_ended",
        title: "You no longer supervise Peeler",
        text: null,
        path: "/",
      },
    ])

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "supervisor_replaced",
          title,
          text: null,
          path: `/projects/${team.id}/team`,
        },
      ])
    }

    expect(await world.bellOf(team.efua)).toEqual([
      {
        kind: "project_invited",
        title: "Prof. Akua Sarpong invites you to Peeler",
        text: "As supervisor",
        path: "/invitations",
      },
    ])
    expect(await world.bellOf(team.akua)).toEqual([])
    expect(world.sent()).toEqual([
      [LECTURER.email, "You no longer supervise Peeler"],
      ["student.lead@university.example", title],
      [EFUA.email, "Prof. Akua Sarpong invites you to Peeler"],
    ])

    for (const { text } of world.transport().sent) {
      expect(text).not.toMatch(/left|moved/i)
    }
  })

  it("nothing is undone by an email that fails", async () => {
    world.transport().send = () => Promise.reject(new Error("no connection"))
    await world.replace(team, team.akua, typed(EFUA))

    expect((await world.requestsOf(team.id)).at(-1)).toMatchObject({
      status: "confirmed",
    })
    expect((await world.invitationOf(team.id, EFUA.email)).status).toBe(
      "pending"
    )
  })
})

describe("the log", () => {
  it("holds both supervisors, the reason, what happened and who did it, for good", async () => {
    await world.replace(team, team.akua)

    const [line] = await world.replacedLines()
    const [old, chosen] = await world.requestsOf(team.id)

    expect(line).toMatchObject({
      groupId: team.mechanical,
      requestId: chosen!.id,
      actorId: team.akua,
      reason: "Has left",
      createdAt: chosen!.askedAt,
      oldValue: {
        requestId: old!.id,
        supervisorName: LECTURER.name,
        supervisorEmail: LECTURER.email,
      },
      newValue: {
        requestId: chosen!.id,
        supervisorName: EFUA.name,
        supervisorEmail: EFUA.email,
        details: "She moved to another university.",
      },
    })

    const { rows } = await database.pool.query(
      "SELECT action FROM supervisor_log WHERE request_id = ANY($1) ORDER BY action",
      [[old!.id, chosen!.id]]
    )

    expect(rows.map(({ action }) => action)).toEqual([
      "request_asked",
      "request_asked",
      "request_withdrawn",
      "supervisor_replaced",
    ])

    for (const change of [
      "UPDATE supervisor_log SET reason = 'Other' WHERE id = $1",
      "DELETE FROM supervisor_log WHERE id = $1",
    ]) {
      await expect(database.pool.query(change, [line!.id])).rejects.toThrow(
        "supervisor_log lines cannot be changed or deleted"
      )
    }
  })
})

describe("two people at once", () => {
  it("of two replacements, one is saved", async () => {
    const seen = await world.seen(team.id)

    const results = await Promise.allSettled([
      world.replace(team, team.akua, typed(EFUA), { as: seen }),
      world.replace(team, team.ama, typed(YAA), { as: seen }),
    ])

    expect(results.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(results.find(({ status }) => status === "rejected")).toMatchObject({
      reason: { message: CHANGED },
    })
    expect(await world.replacementsOf(team)).toHaveLength(1)
    expect(
      (await world.requestsOf(team.id)).filter(
        ({ status }) => status === "confirmed"
      )
    ).toHaveLength(1)
  })

  it("the database allows one open replacement for each project", async () => {
    await world.replace(team, team.akua)

    await expect(
      database.pool.query(
        "INSERT INTO supervisor_replacements (project_id, reason, opened_by, opened_at, old_request_id, waits_for, waiting_since) SELECT project_id, 'cannot_supervise', opened_by, now(), old_request_id, waits_for, now() FROM supervisor_replacements"
      )
    ).rejects.toThrow("supervisor_replacements_open_unique")
  })

  it.each(["the approval", "the replacement"])(
    "an approval by the old supervisor counts only when it came first, with %s sent first",
    async (first) => {
      await world.submitted(team)

      const both = [
        () => world.approve(team, team.lecturer),
        () => world.replace(team, team.akua),
      ]

      const [one, other] = await Promise.allSettled(
        (first === "the approval" ? both : both.toReversed()).map((run) =>
          run()
        )
      )

      const [approval, replacement] =
        first === "the approval" ? [one, other] : [other, one]

      expect(replacement!.status).toBe("fulfilled")

      const [submission] = await world.submissions(team)

      if (approval!.status === "fulfilled") {
        expect(submission).toMatchObject({
          decision: "approved",
          decidedBy: team.lecturer,
        })
      } else {
        expect(approval).toMatchObject({ reason: { message: NOT_FOUND } })
        expect(submission!.decision).toBeNull()
        expect(await world.phaseState(team)).toBe("in_review")
      }
    }
  )
})
