import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  phaseSubmissions,
  projectPhases,
  supervisorContacts,
} from "@/db/schema"
import { TEAMS_PATH } from "@/lib/groups"
import { refused } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { inviteObserver } from "@/server/projects/invite"
import { EFUA, LECTURER, NOW } from "@/server/projects/testing"

import { askForReplacement } from "./ask-for-replacement"
import { recheckSupervisor } from "./confirmed-supervisor"
import { silenceFor } from "./phase-waits"
import { endSilence } from "./replacements"
import {
  createReplacementWorld,
  typed,
  WHY,
  WRITTEN,
  type ReplacingTeam,
} from "./testing"

const world = createReplacementWorld()

const { database, ctx } = world

let team: ReplacingTeam

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

// Mondays to Fridays of January 2027. The 4th is a Monday.
const jan = (day: number) =>
  new Date(`2027-01-${String(day).padStart(2, "0")}T10:00:00Z`)

const YAA = {
  name: "Ing. Yaa Boakye",
  email: "yaa.boakye@millworks.example",
  title: "Production engineer",
}

const AKUA = "department.contact@university.example"

const AMA = "ops@imhogen.example"

const LEADER = "student.lead@university.example"

const NOT_FOUND = "Page not found"

const TOO_EARLY = "You can ask for this once a phase has waited 5 working days."

const STUDENT =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

const ALREADY_SUPERVISES = "This person is already this project's supervisor."

const BOTH = "Enter both the name and the email."

const ASKED = "A replacement was already asked for."

const CHOSEN = "A new supervisor was already chosen."

const CANNOT =
  "This supervisor can no longer supervise, so someone else must be chosen."

const ENDED = "This request no longer waits."

const NO_ANSWER = { reason: "no_answer" }

// Under which field a refused form says what.
const errorsOf = (change: Promise<unknown>) =>
  change.then(
    () => "it was not refused",
    (
      error: Error & {
        cause?: { issues?: { path: string[]; message: string }[] }
      }
    ) => error.cause?.issues?.map(({ path, message }) => [path[0], message])
  )

const statuses = async () =>
  (await world.replacementsOf(team)).map(({ status, ending }) => [
    status,
    ending,
  ])

const becomesStudent = (personId: string) =>
  database.pool.query(
    "UPDATE person_profiles SET persona = 'student' WHERE person_id = $1",
    [personId]
  )

const recheck = (now = jan(12)) =>
  recheckSupervisor({
    ctx: { database, transport: world.transport() },
    input: { projectId: team.id },
    now,
  })

const waiting = async (actor: string, now?: Date) =>
  (await world.waitingList(actor, now)).toReplace

async function addObserver(personId: string, kind: "observer" | "mentor") {
  await inviteObserver({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, ...(await world.emailOf(personId)), kind },
    now: NOW,
  })
  await world.accept(team.id, personId)
}

const makeContact = (groupId: string, email: string) =>
  database.insert(supervisorContacts).values({
    groupId,
    name: "Another contact",
    email,
    position: "association_admin",
    howChecked: "Called them",
    addedBy: team.ama,
  })

const ASSOCIATION = {
  teamKind: "student_association",
  group: "MechEng Student Assoc.",
} as const

describe("when a team may say Does not answer", () => {
  it.each([
    { refusedOn: undefined, now: 8, days: 4, may: false },
    { refusedOn: undefined, now: 11, days: 5, may: true },
    { refusedOn: 12, now: 18, days: 4, may: false },
    { refusedOn: 12, now: 19, days: 5, may: true },
  ])(
    "submitted on the 4th, refused on $refusedOn, on the $now: $days days",
    async ({ refusedOn, now, days, may }) => {
      await world.submitted(team, jan(4))

      if (refusedOn) {
        await world.askTeam(team, team.kwaku, NO_ANSWER, jan(11))
        await world.refuse(team, team.akua, "Wait", { now: jan(refusedOn) })
      }

      expect((await silenceFor(database, team.id, jan(now)))?.days).toBe(days)
      expect(
        (await world.seenBy(team, team.esi, jan(now))).replacement.mayAsk
      ).toEqual({
        isSilent: may,
        silence: `P1 has waited ${days} of 5 working days`,
      })

      const answer = await errorsOf(
        world.askTeam(team, team.esi, NO_ANSWER, jan(now))
      )

      expect(answer).toEqual(
        may ? "it was not refused" : [["reason", TOO_EARLY]]
      )
    }
  )

  it("not while no phase waits, and the page says so", async () => {
    expect((await world.seenBy(team, team.esi)).replacement.mayAsk).toEqual({
      isSilent: false,
      silence: "No phase is waiting",
    })
    expect(await errorsOf(world.askTeam(team, team.esi, NO_ANSWER))).toEqual([
      ["reason", TOO_EARLY],
    ])
  })

  it("a refusal of another reason holds nothing back, and none holds back the contact", async () => {
    await world.submitted(team, jan(4))
    await world.askTeam(team, team.kwaku, {}, jan(11))
    await world.refuse(team, team.akua, "She is here", { now: jan(12) })
    expect((await silenceFor(database, team.id, jan(12)))?.days).toBe(6)

    await world.askTeam(team, team.kwaku, NO_ANSWER, jan(12))
    await world.refuse(team, team.akua, "Wait", { now: jan(12) })
    expect(
      await refused(world.askTeam(team, team.kwaku, NO_ANSWER, jan(12)))
    ).not.toBe("it was not refused")
    await world.replace(team, team.akua, typed(EFUA, NO_ANSWER), {
      now: jan(12),
    })
    expect(await statuses()).toEqual([
      ["ended", "refused"],
      ["ended", "refused"],
      ["invited", null],
    ])
  })
})

describe("whom a request goes to", () => {
  it.each([
    {
      team: "an independent team",
      form: { teamKind: "independent", group: "" },
      contact: undefined,
      imhogenReason: "independent_team",
    },
    {
      team: "a group with no contact",
      form: ASSOCIATION,
      contact: undefined,
      imhogenReason: "no_contact",
    },
    {
      team: "a group whose only contact is on the team",
      form: ASSOCIATION,
      contact: "association.contact@university.example",
      imhogenReason: "contact_on_team",
    },
    {
      team: "a group whose only contact is the supervisor",
      form: ASSOCIATION,
      contact: EFUA.email,
      imhogenReason: "contact_on_team",
    },
    {
      team: "any other group",
      form: ASSOCIATION,
      contact: "admin@association.example",
      imhogenReason: null,
    },
  ] as const)("$team", async ({ form, contact, imhogenReason }) => {
    const other = await world.anotherTeam(
      team,
      { ...EFUA, id: team.efua },
      form
    )

    const admin = await world.addPerson("An admin", "admin@association.example")

    if (contact) {
      await makeContact(team.association, contact)
    }

    await world.quiet()
    await world.askTeam(other, team.kofi)

    expect(await world.replacementsOf(other)).toMatchObject([
      {
        waitsFor: imhogenReason ? "imhogen" : "contact",
        imhogenReason,
        waitingSince: NOW,
      },
    ])

    const list = await world.waitingList(team.ama)

    expect(list.toReplace).toMatchObject([{ imhogenReason }])
    expect(list.count).toBe(imhogenReason ? 1 : 0)

    // Those it waits for hear of it, and nobody else who decides.
    const [told, untold] = imhogenReason ? [team.ama, admin] : [admin, team.ama]

    expect(await world.bellOf(told)).toMatchObject([
      { kind: "replacement_asked", path: "/supervisors" },
    ])
    expect(await world.bellOf(untold)).toEqual([])
  })

  it("stays with IMHOGEN each time it comes back to be chosen", async () => {
    const other = await world.anotherTeam(
      team,
      { ...EFUA, id: team.efua },
      ASSOCIATION
    )

    const yaa = await world.addPerson(YAA.name, YAA.email, "lecturer")

    await world.askTeam(other, team.kofi)
    await makeContact(team.association, "admin@association.example")
    await world.replace(other, team.ama, typed(YAA), { now: jan(4) })
    await world.decline(other, yaa, jan(5))

    expect(await world.replacementsOf(other)).toMatchObject([
      {
        status: "choosing",
        waitsFor: "imhogen",
        imhogenReason: "no_contact",
        waitingSince: jan(5),
      },
    ])
  })

  it("also when the student rule opened it", async () => {
    await makeContactOfDepartmentTheSupervisor()
    await becomesStudent(team.lecturer)
    await recheck()

    expect(await world.replacementsOf(team)).toMatchObject([
      { waitsFor: "imhogen", imhogenReason: "contact_on_team" },
    ])
  })
})

// The department's one contact is the supervisor.
const makeContactOfDepartmentTheSupervisor = () =>
  database.update(supervisorContacts).set({ email: LECTURER.email })

describe("asking for a replacement", () => {
  it("changes nothing by itself, and is on the list of whoever decides", async () => {
    await world.submitted(team, jan(4))
    await world.askTeam(team, team.esi, { ...NO_ANSWER, ...EFUA }, jan(11))

    expect(await world.rolesOf(team.id, team.lecturer)).toEqual(["SUP"])
    expect(await world.waitingList(team.akua, jan(12))).toMatchObject({
      count: 1,
      toReplace: [
        {
          project: { name: "Peeler" },
          group: "Mechanical, KNUST",
          students: ["Abena Darkoa", "Esi Mansah", "Kwaku Boateng"],
          supervisor: { name: LECTURER.name, email: LECTURER.email },
          why: {
            kind: "asked",
            reason: "no_answer",
            details: WRITTEN,
            by: "Esi Mansah",
          },
          mayRefuse: true,
          waited: "1 working day",
          waitsFor: "contact",
          replace: {
            isChoosingAgain: false,
            isSilent: true,
            asked: { reason: "no_answer", details: WRITTEN },
            suggested: { name: EFUA.name, email: EFUA.email },
          },
        },
      ],
    })
    // Staff see it, and it is not in their number.
    expect(await world.waitingList(team.ama)).toMatchObject({
      count: 0,
      toReplace: [{ waitsFor: "contact" }],
    })
    expect(await world.teamsOf(team.akua)).toMatchObject([
      { status: { kind: "asked" }, supervisor: { name: LECTURER.name } },
    ])

    // The supervisor keeps every right.
    await world.sendBack(team, team.lecturer, "Again", jan(12))
    expect(await world.phaseState(team)).toBe("open")
  })

  it("suggests somebody who is on the group's list by their entry there", async () => {
    await world.anotherTeam(team, { ...EFUA, id: team.efua })
    await world.replace(team, team.akua)
    await world.accept(team.id, team.efua)
    await world.askTeam(team, team.kwaku, LECTURER)

    const [row] = await waiting(team.akua)

    expect(row!.replace.suggested?.listedId).toBe(row!.replace.listed[0]!.id)
  })

  it("fills in nobody who would choose themselves", async () => {
    await world.askTeam(team, team.kwaku, { name: "Akua Sarpong", email: AKUA })

    expect((await waiting(team.akua))[0]!.replace.suggested).toBeUndefined()
    expect((await waiting(team.ama))[0]!.replace.suggested).toBeDefined()
  })

  it.each([
    [{ reason: "" }, [["reason", "Choose a reason."]]],
    [{ reason: "cannot_supervise" }, [["reason", "Choose a reason."]]],
    [{ details: " " }, [["details", "Say what happened."]]],
    [
      { details: "a".repeat(501) },
      [["details", "Use at most 500 characters."]],
    ],
    [{ name: EFUA.name }, [["email", BOTH]]],
    [{ email: EFUA.email }, [["name", BOTH]]],
    [
      { name: "Ed", email: "x" },
      [
        ["name", "Enter the supervisor's full name."],
        ["email", "Enter a full email address."],
      ],
    ],
  ])("refuses %j", async (form, errors) => {
    expect(await errorsOf(world.askTeam(team, team.kwaku, form))).toEqual(
      errors
    )
    expect(await statuses()).toEqual([])
  })

  it("refuses a student and the present supervisor as a suggestion", async () => {
    const suggests = (email: string) =>
      refused(world.askTeam(team, team.kwaku, { name: "Somebody", email }))

    expect(await suggests("cad.specialist@university.example")).toBe(STUDENT)
    expect(await suggests("Supervisor.CL3+x@university.example")).toBe(
      ALREADY_SUPERVISES
    )
    expect(await statuses()).toEqual([])
  })

  it("is refused while one is open, also once somebody was chosen", async () => {
    await world.askTeam(team, team.esi)
    expect(await refused(world.askTeam(team, team.kwaku))).toBe(ASKED)
    await world.replace(team, team.akua)
    expect(await refused(world.askTeam(team, team.kwaku))).toBe(ASKED)
    await world.decline(team, team.efua)
    expect(await refused(world.askTeam(team, team.kwaku))).toBe(ASKED)
  })

  it("is not there before the first phase opened, and stays when a route change took the phase away", async () => {
    const id = await world.start(team.kofi, await world.addWorkspace(team.kofi))

    await world.inviteLecturer(id, team.kofi)
    await world.accept(id, team.lecturer)

    expect((await world.seenBy({ id }, team.kofi)).replacement).toMatchObject({
      mayStop: false,
      maySuggest: false,
    })
    expect(
      (await world.seenBy({ id }, team.kofi)).replacement.mayAsk
    ).toBeUndefined()
    expect(
      (await world.seenBy({ id }, team.lecturer)).replacement.mayStop
    ).toBe(false)
    expect(await refused(world.askTeam({ id }, team.kofi))).toBe(NOT_FOUND)
    expect(await refused(world.stop({ id }, team.lecturer))).toBe(NOT_FOUND)

    await world.changeRoute(team, "existing_process", "AC-PR-A")
    expect((await world.detailsOf(team.id)).readyAt).toBeNull()
    expect(
      (await world.seenBy(team, team.esi)).replacement.mayAsk
    ).toBeDefined()
    await world.askTeam(team, team.esi, { reason: "has_left" })
    expect(await waiting(team.akua)).toHaveLength(1)
  })
})

describe("the supervisor's own request", () => {
  it("takes the place of the team's and keeps its suggestion", async () => {
    await world.askTeam(team, team.esi, EFUA)
    await world.stop(team, team.lecturer, WHY, jan(5))

    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "ended", ending: "supervisor_asked", askedBy: "team" },
      {
        status: "choosing",
        reason: "asked_to_stop",
        details: WHY,
        askedBy: "supervisor",
        openedBy: team.lecturer,
        suggestedName: EFUA.name,
        suggestedEmail: EFUA.email,
        waitingSince: jan(5),
      },
    ])
    expect(await waiting(team.akua)).toMatchObject([
      {
        why: { reason: "asked_to_stop", details: WHY, by: LECTURER.name },
        mayRefuse: false,
      },
    ])
    expect(await refused(world.refuse(team, team.akua))).toBe(
      "This supervisor asked to stop, so someone else must be chosen."
    )
    expect(await refused(world.stop(team, team.lecturer))).toBe(ASKED)
  })

  it("may leave the reason out, and the team cannot withdraw it", async () => {
    await world.stop(team, team.lecturer, "")
    expect(await world.replacementsOf(team)).toMatchObject([{ details: null }])
    expect(await refused(world.takeBack(team, team.kwaku))).toBe(NOT_FOUND)
    await world.takeBack(team, team.lecturer)
    expect(await statuses()).toEqual([["ended", "withdrawn"]])
    expect(await world.waitingList(team.akua)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(
      await errorsOf(world.stop(team, team.lecturer, "a".repeat(501)))
    ).toEqual([["details", "Use at most 500 characters."]])
  })

  it("is only the supervisor's", async () => {
    expect(await refused(world.stop(team, team.kwaku))).toBe(NOT_FOUND)
  })
})

describe("suggesting someone", () => {
  it("replaces the suggestion before, by any student", async () => {
    await world.askTeam(team, team.esi, EFUA)
    await world.suggest(team, team.abena, YAA)

    expect(await world.replacementsOf(team)).toMatchObject([
      { suggestedName: YAA.name, suggestedEmail: YAA.email, waitingSince: NOW },
    ])
    expect(
      await errorsOf(world.suggest(team, team.esi, { name: "", email: "" }))
    ).toEqual([
      ["name", BOTH],
      ["email", BOTH],
    ])
    expect(
      await errorsOf(world.suggest(team, team.esi, { ...YAA, name: "" }))
    ).toEqual([["name", BOTH]])
    expect(
      await refused(
        world.suggest(team, team.esi, {
          name: "Yaw Frimpong",
          email: "analysis.eng@university.example",
        })
      )
    ).toBe(STUDENT)
    expect(await refused(world.suggest(team, team.esi, LECTURER))).toBe(
      ALREADY_SUPERVISES
    )
    expect(await refused(world.suggest(team, team.lecturer, YAA))).toBe(
      "Only a student on the team can do this."
    )
  })

  it("waits for a chosen person's answer, and needs a request", async () => {
    expect(await refused(world.suggest(team, team.esi, YAA))).toBe(ENDED)
    await world.replace(team, team.akua)
    expect(await refused(world.suggest(team, team.esi, YAA))).toBe(CHOSEN)
  })
})

describe("after a decline", () => {
  it("a student cannot withdraw but can suggest, and the row is back with its days at zero", async () => {
    await world.askTeam(team, team.kwaku, EFUA, jan(4))
    await world.replace(team, team.akua, typed(EFUA), { now: jan(5) })
    expect(await waiting(team.akua)).toEqual([])
    expect(await world.replacementsOf(team)).toMatchObject([
      { status: "invited", waitingSince: jan(5) },
    ])

    await world.decline(team, team.efua, jan(12))

    expect(await refused(world.takeBack(team, team.kwaku))).toBe(CHOSEN)
    expect(await refused(world.refuse(team, team.akua))).toBe(CHOSEN)
    expect(await refused(world.inviteLecturer(team.id, team.kwaku, YAA))).toBe(
      "The first phase is open, so the supervisor cannot be changed here."
    )

    const row = {
      supervisor: undefined,
      why: { kind: "declined", name: EFUA.name },
      mayRefuse: false,
      waited: "Today",
      waitingSince: jan(12),
    }

    expect(await waiting(team.akua, jan(12))).toMatchObject([
      // Whoever declined is not filled in again.
      { ...row, replace: { isChoosingAgain: true, suggested: undefined } },
    ])
    expect((await world.seenBy(team, team.esi)).replacement).toEqual({
      maySuggest: true,
      mayStop: false,
      choosing: {
        kind: "declined",
        name: EFUA.name,
        waitsFor: "contact",
        suggested: { name: EFUA.name, email: EFUA.email },
      },
    })

    await world.suggest(team, team.kwaku, YAA)
    expect(await waiting(team.akua, jan(12))).toMatchObject([
      { ...row, replace: { suggested: { email: YAA.email } } },
    ])
  })
})

describe("refusing the team's request", () => {
  it("keeps the supervisor, is in Decided, and the team reads why until it asks again", async () => {
    await world.askTeam(team, team.esi)
    await world.refuse(team, team.akua, "She is back on Monday.", {
      now: jan(4),
    })

    expect(await world.waitingList(team.akua)).toMatchObject({
      count: 0,
      toReplace: [],
      decided: expect.arrayContaining([
        expect.objectContaining({
          supervisor: expect.objectContaining({ name: LECTURER.name }),
          result: "Not replaced",
          reason: "She is back on Monday.",
          decidedAt: jan(4),
          decidedBy: "Prof. Akua Sarpong",
        }),
      ]),
    })

    const refusal = async (actor: string) =>
      (await world.seenBy(team, actor)).replacement.refused

    expect(await refusal(team.kwaku)).toEqual({
      reason: "She is back on Monday.",
      at: jan(4),
    })
    expect(await refusal(team.lecturer)).toBeUndefined()

    await world.askTeam(team, team.esi, {}, jan(5))
    expect(await refusal(team.kwaku)).toBeUndefined()
    await world.takeBack(team, team.esi)
    expect(await refusal(team.kwaku)).toBeUndefined()

    await world.askTeam(team, team.esi, {}, jan(6))
    await world.refuse(team, team.akua, "No", { now: jan(6) })
    expect(await refusal(team.kwaku)).toBeDefined()
    await world.replace(team, team.akua)
    await world.accept(team.id, team.efua)
    expect(await refusal(team.kwaku)).toBeUndefined()
  })

  it("needs a reason", async () => {
    await world.askTeam(team, team.esi)
    expect(await errorsOf(world.refuse(team, team.akua, " "))).toEqual([
      ["reason", "Say why, so the team knows what to do."],
    ])
    expect(await waiting(team.akua)).toHaveLength(1)
  })
})

describe("replacing on a request", () => {
  it("answers it, with one row in Decided", async () => {
    await world.askTeam(team, team.esi, EFUA)

    const id = await world.replacementIdOf(team)

    await world.replace(team, team.akua, typed(EFUA, { details: "He left." }))

    expect(await world.replacementsOf(team)).toMatchObject([
      // The asker's own words stay.
      { id, status: "invited", details: WRITTEN, openedBy: team.esi },
    ])
    expect((await world.replacedLines())[0]).toMatchObject({
      reason: "Has left",
      newValue: { details: "He left.", replacementId: id },
    })

    const { decided } = await world.waitingList(team.akua)

    expect(decided.map(({ result }) => result)).toEqual([
      `Replaced by ${EFUA.name}`,
    ])
  })

  it("is asked why, and what happened", async () => {
    await world.askTeam(team, team.esi)
    expect(
      await errorsOf(
        world.replace(team, team.akua, typed(EFUA, { reason: "", details: "" }))
      )
    ).toEqual([
      ["reason", "Choose a reason."],
      ["details", "Say what happened."],
    ])
  })

  it("from a page that did not show it yet answers it all the same", async () => {
    const as = await world.seen(team.id)

    await world.askTeam(team, team.esi)
    await world.replace(team, team.akua, typed(EFUA), { as })
    expect(await statuses()).toEqual([["invited", null]])
  })
})

describe("deciding a request that ended", () => {
  it("is refused, whoever decides and however it ended", async () => {
    await world.askTeam(team, team.esi)

    const as = await world.seen(team.id)
    const late = { replacementId: as.replacementId! }

    await world.takeBack(team, team.kwaku)

    expect(
      await refused(world.replace(team, team.akua, typed(EFUA), { as }))
    ).toBe(ENDED)
    expect(await refused(world.refuse(team, team.ama, "No", late))).toBe(ENDED)
    expect(await refused(world.takeBack(team, team.esi, late))).toBe(ENDED)
    expect(await world.rolesOf(team.id, team.lecturer)).toEqual(["SUP"])
  })

  it("closed projects refuse every change", async () => {
    await world.askTeam(team, team.esi)

    const as = await world.seen(team.id)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })

    for (const change of [
      () => world.askTeam(team, team.esi),
      () => world.stop(team, team.lecturer),
      () => world.suggest(team, team.esi, YAA),
      () => world.takeBack(team, team.esi),
      () => world.refuse(team, team.akua),
      () => world.replace(team, team.akua, typed(EFUA), { as }),
    ]) {
      expect(await refused(change())).toBe("This project is closed.")
    }
  })
})

describe("closing the project", () => {
  it("ends the request, which leaves the list, both counts and the bells", async () => {
    await world.quiet()
    await world.askTeam(team, team.esi)
    expect(await world.unreadOf(team.akua)).toHaveLength(1)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })

    expect(await statuses()).toEqual([["ended", "project_closed"]])
    expect(await world.waitingList(team.akua)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(await waiting(team.ama)).toEqual([])
    expect(await world.unreadOf(team.akua)).toEqual([])
  })

  it("reads what the bell said of a decline", async () => {
    await world.replace(team, team.akua)
    await world.decline(team, team.efua)
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "We stop" },
    })

    expect(
      (await world.unreadOf(team.akua)).filter(
        ({ path }) => path === TEAMS_PATH
      )
    ).toEqual([])
  })
})

describe("when the supervisor answers", () => {
  const silent = async () => {
    await world.submitted(team, jan(4))
    await world.quiet()
    await world.askTeam(team, team.esi, NO_ANSWER, jan(11))
    expect(await world.unreadOf(team.akua)).toHaveLength(1)
  }

  const isOver = async () => {
    expect(await world.replacementsOf(team)).toMatchObject([
      {
        status: "ended",
        ending: "supervisor_answered",
        endedBy: team.lecturer,
      },
    ])
    expect(await world.waitingList(team.akua)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(await world.waitingList(team.ama)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(await world.unreadOf(team.akua)).toEqual([])
  }

  it("by approving, the request ends", async () => {
    await silent()
    await world.approve(team, team.lecturer)
    await isOver()
  })

  it("by sending back, the request ends", async () => {
    await silent()
    await world.sendBack(team, team.lecturer)
    await isOver()
  })

  it("by putting the approved version back while the change is in review, the request ends", async () => {
    await world.submitted(team, jan(4))
    await world.approve(team, team.lecturer, { now: jan(4) })
    await world.ask(team, team.kwaku, { now: jan(4) })
    await world.reopen(team, team.lecturer, jan(4))
    await world.submitAgain(team, jan(5))
    await world.quiet()
    await world.askTeam(team, team.esi, NO_ANSWER, jan(12))
    expect(await statuses()).toEqual([["choosing", null]])

    await world.putBack(team, team.lecturer, { now: jan(13) })
    expect(await world.phaseState(team)).toBe("approved")
    await isOver()
  })

  // 02A approved, and open again for a change.
  async function reopened() {
    await world.submitted(team, jan(4))
    await world.approve(team, team.lecturer, { now: jan(4) })
    await world.ask(team, team.kwaku, { now: jan(4) })
    await world.reopen(team, team.lecturer, jan(4))
  }

  it("not by putting back a phase that waits for nobody: the one in review still does", async () => {
    await reopened()

    // The second phase, in review since the 4th.
    await database
      .update(projectPhases)
      .set({ state: "in_review" })
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02B")
        )
      )
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02B",
      submittedBy: team.kwaku,
      submittedAt: jan(4),
      checkResults: [],
      limitValues: {},
    })
    await world.askTeam(team, team.esi, NO_ANSWER, jan(11))
    await world.putBack(team, team.lecturer, { now: jan(12) })

    expect(await statuses()).toEqual([["choosing", null]])
  })

  it("not by putting back a phase in review, when the request has another reason", async () => {
    await reopened()
    await world.submitAgain(team, jan(5))
    await world.askTeam(team, team.esi, { reason: "has_left" }, jan(5))
    await world.putBack(team, team.lecturer, { now: jan(6) })

    expect(await statuses()).toEqual([["choosing", null]])
  })

  // Whatever else answers calls the same function.
  it("in any other way that calls endSilence, the request ends with it", async () => {
    await silent()
    await database.transaction((transaction) =>
      endSilence(
        { transaction, actor: team.lecturer },
        { projectId: team.id, now: jan(12) }
      )
    )
    await isOver()
  })

  it("a refused decision ends nothing", async () => {
    await silent()
    await refused(world.sendBack(team, team.lecturer, ""))
    expect(await waiting(team.akua)).toHaveLength(1)
  })

  it("a request with another reason stays", async () => {
    await world.submitted(team, jan(4))
    await world.askTeam(team, team.esi, { reason: "has_left" })
    await world.approve(team, team.lecturer)
    expect(await waiting(team.akua)).toHaveLength(1)
  })
})

describe("the student rule, while a request waits", () => {
  it.each(["the team", "the supervisor"])(
    "refuses the supervisor when %s had asked, and one replacement is open",
    async (asker) => {
      await world.askTeam(team, team.esi, EFUA, jan(4))

      if (asker === "the supervisor") {
        await world.stop(team, team.lecturer, "", jan(5))
      }

      const id = await world.replacementIdOf(team)

      // A student who joins has the supervisor's phone.
      await database.pool.query(
        "UPDATE person_profiles SET phone = (SELECT phone FROM person_profiles WHERE person_id = $1) WHERE person_id = $2",
        [team.lecturer, team.yaw]
      )
      await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
      await world.join(team.id, team.kwaku, team.yaw, ["TE"])

      expect(await world.rolesOf(team.id, team.yaw)).toEqual(["TE"])
      expect(await world.rolesOf(team.id, team.lecturer)).toEqual([])
      expect(
        (await world.replacementsOf(team)).filter(
          ({ status }) => status !== "ended"
        )
      ).toMatchObject([
        {
          id,
          status: "choosing",
          reason: "cannot_supervise",
          suggestedEmail: EFUA.email,
          waitingSince: NOW,
          waitsFor: "contact",
        },
      ])
      expect(
        (await world.replacementLines()).filter(
          ({ action }) => action === "replacement_reason_changed"
        )
      ).toMatchObject([{ actorId: systemActor }])

      const mine = { replacementId: id }

      expect(await refused(world.takeBack(team, team.esi, mine))).toBe(
        asker === "the team" ? CANNOT : NOT_FOUND
      )
      expect(await refused(world.takeBack(team, team.lecturer, mine))).toBe(
        NOT_FOUND
      )
      expect(await refused(world.refuse(team, team.akua, "No", mine))).toBe(
        CANNOT
      )
      expect(await waiting(team.akua)).toMatchObject([
        {
          why: { kind: "refused", name: LECTURER.name },
          mayRefuse: false,
          replace: {
            isChoosingAgain: true,
            suggested: { email: EFUA.email },
          },
        },
      ])
      // Those of a supervisor who lost the project hear, as before.
      expect(
        (await world.bellOf(team.akua)).filter(
          ({ kind }) => kind === "supervisor_decided"
        )
      ).toHaveLength(1)
    }
  )
})

describe("who sees and does what", () => {
  it("an observer sees nothing, and neither they, a mentor, another team nor another group's contact may do anything", async () => {
    await addObserver(team.efua, "observer")

    const other = await world.anotherTeam(
      team,
      { ...YAA, id: await world.addPerson(YAA.name, YAA.email, "lecturer") },
      ASSOCIATION
    )

    const admin = await world.addPerson("An admin", "admin@association.example")

    await makeContact(team.association, "admin@association.example")
    await world.askTeam(team, team.esi)

    expect((await world.seenBy(team, team.efua)).replacement).toEqual({
      maySuggest: false,
      mayStop: false,
    })

    const mentor = await world.addPerson(
      "A mentor",
      "mentor@x.example",
      "lecturer"
    )

    await inviteObserver({
      ctx: ctx(team.kofi),
      input: {
        projectId: other.id,
        name: "A mentor",
        email: "mentor@x.example",
        kind: "mentor",
      },
      now: NOW,
    })
    await world.accept(other.id, mentor)
    await world.askTeam(other, team.kofi)
    expect((await world.seenBy(other, mentor)).replacement).toEqual({
      maySuggest: false,
      mayStop: false,
    })

    const attempts = [
      // On the project, but only reading.
      [team, team.efua],
      [other, mentor],
      // Another team's.
      [team, team.kofi],
      // Another group's contact, who may not decide this one.
      [team, admin],
    ] as const

    for (const [project, actor] of attempts) {
      for (const change of [
        () => world.askTeam(project, actor),
        () => world.suggest(project, actor, EFUA),
        () => world.stop(project, actor),
        () => world.takeBack(project, actor),
        () => world.refuse(project, actor),
        () => world.replace(project, actor),
      ]) {
        expect([
          "Page not found",
          "Only a student on the team can do this.",
        ]).toContain(await refused(change()))
      }
    }

    expect((await waiting(admin)).map(({ project }) => project.name)).toEqual([
      "Slicer",
    ])
    expect(await statuses()).toEqual([["choosing", null]])
  })

  it("the supervisor sees the reason, and not the text or the suggestion", async () => {
    await world.askTeam(team, team.esi, EFUA)

    const { replacement } = await world.seenBy(team, team.lecturer)

    expect(replacement).toEqual({
      maySuggest: false,
      mayStop: true,
      asked: {
        id: expect.any(String),
        by: "team",
        reason: "has_left",
        askedBy: "Esi Mansah",
        askedAt: NOW,
        waitsFor: "contact",
        details: undefined,
        suggested: undefined,
        mayWithdraw: false,
      },
    })
    expect((await world.seenBy(team, team.abena)).replacement).toMatchObject({
      maySuggest: true,
      asked: {
        details: WRITTEN,
        suggested: { email: EFUA.email },
        mayWithdraw: true,
      },
    })
  })

  it("students do not see why the supervisor asks to stop", async () => {
    await world.stop(team, team.lecturer)
    expect(JSON.stringify(await world.seenBy(team, team.esi))).not.toContain(
      WHY
    )
  })

  it("staff or a contact who is on the team, or supervises it, does not see it", async () => {
    await world.anotherTeam(team, { ...EFUA, id: team.efua })
    await makeContactOfDepartmentTheSupervisor()
    await world.askTeam(team, team.esi)

    expect(await world.waitingList(team.lecturer)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(await refused(world.refuse(team, team.lecturer))).toBe(NOT_FOUND)

    await addObserver(team.ama, "observer")
    expect(await world.waitingList(team.ama)).toMatchObject({
      count: 0,
      toReplace: [],
    })
    expect(await refused(world.refuse(team, team.ama))).toBe(NOT_FOUND)
  })

  it("a contact also sees and decides one that is with IMHOGEN, and staff have those first", async () => {
    const other = await world.anotherTeam(team, { ...EFUA, id: team.efua })

    await world.askTeam(team, team.esi, {}, jan(4))
    await world.askTeam(other, team.kofi, {}, jan(5))
    expect(
      (await waiting(team.ama)).map(({ project }) => project.name)
    ).toEqual(["Slicer", "Peeler"])

    await database.pool.query(
      "UPDATE supervisor_replacements SET waits_for = 'imhogen', imhogen_reason = 'no_answer' WHERE project_id = $1",
      [team.id]
    )
    expect(await world.waitingList(team.akua)).toMatchObject({
      count: 1,
      toReplace: [{ waitsFor: "imhogen", imhogenReason: "no_answer" }],
    })
    // The longest wait first.
    expect(
      (await waiting(team.ama)).map(({ project }) => project.name)
    ).toEqual(["Peeler", "Slicer"])
    await world.refuse(team, team.akua)
    expect(await waiting(team.akua)).toEqual([])
  })
})

describe("who is told", () => {
  const TEAM_PAGE = () => `/projects/${team.id}/team`

  it("the team asked: whoever it waits for, and the supervisor with the reason", async () => {
    await world.submitted(team, jan(4))
    await world.quiet()
    await world.askTeam(team, team.esi, NO_ANSWER, jan(11))

    const title = `Esi Mansah asked to replace ${LECTURER.name} on Peeler`
    const asked = "The team asked for another supervisor for Peeler"

    expect(await world.bellOf(team.akua)).toEqual([
      {
        kind: "replacement_asked",
        title,
        text: "Does not answer",
        path: "/supervisors",
      },
    ])
    expect(await world.bellOf(team.lecturer)).toEqual([
      {
        kind: "replacement_asked",
        title: asked,
        text: "Does not answer",
        path: TEAM_PAGE(),
      },
    ])

    for (const nobody of [team.kwaku, team.esi, team.ama]) {
      expect(await world.bellOf(nobody)).toEqual([])
    }

    expect(world.sent()).toEqual([
      [AKUA, title],
      [LECTURER.email, asked],
    ])
    expect(world.transport().sent[1]!.text).toContain(
      "Approve the phase that waits, or send it back, and the request ends."
    )
  })

  it("the supervisor asked to stop: whoever it waits for, and all students", async () => {
    await world.quiet()
    await world.stop(team, team.lecturer)

    const title = `${LECTURER.name} asked to stop supervising Peeler`

    expect(await world.bellOf(team.akua)).toMatchObject([
      { kind: "replacement_asked", title, path: "/supervisors" },
    ])

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "supervisor_asked_to_stop",
          title,
          text: null,
          path: TEAM_PAGE(),
        },
      ])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([
      [AKUA, title],
      [LEADER, title],
    ])
  })

  it("refused: all students with the reason, the supervisor without it", async () => {
    await world.askTeam(team, team.esi)
    await world.quiet()
    await world.refuse(team, team.akua, "She is back on Monday.")

    const title = "The supervisor of Peeler was not replaced"

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toMatchObject([
        { title, text: "She is back on Monday.", path: TEAM_PAGE() },
      ])
    }

    expect(await world.bellOf(team.lecturer)).toMatchObject([
      { title, text: null },
    ])
    expect(await world.bellOf(team.akua)).toEqual([])
    expect(world.sent()).toEqual([[LEADER, title]])
    expect(world.transport().sent[0]!.text).toContain("back on Monday")
  })

  it("withdrawn: nobody anew, and the bell of whoever it waited for is read", async () => {
    await world.quiet()
    await world.askTeam(team, team.esi)

    const mails = world.sent().length

    await world.takeBack(team, team.kwaku)

    expect(await world.unreadOf(team.akua)).toEqual([])
    expect(await world.bellOf(team.akua)).toHaveLength(1)
    // The supervisor's own line is about what the team did, and stays.
    expect(await world.unreadOf(team.lecturer)).toHaveLength(1)
    expect(world.sent()).toHaveLength(mails)
  })

  it("a contact without an account gets the email, and each new request its own", async () => {
    await database.pool.query(
      "UPDATE supervisor_contacts SET email = 'office@university.example'"
    )
    await world.quiet()
    await world.askTeam(team, team.esi, {}, jan(4))
    await world.takeBack(team, team.esi)
    await world.askTeam(team, team.esi, {}, jan(5))

    expect(
      world.sent().filter(([to]) => to === "office@university.example")
    ).toHaveLength(2)
    expect(await world.bellOf(team.ama)).toEqual([])
  })

  it("staff on the team are left out, and a failed email undoes nothing", async () => {
    const other = await world.anotherTeam(team, { ...EFUA, id: team.efua })

    const logs = vi.spyOn(console, "error").mockImplementation(() => undefined)

    await inviteObserver({
      ctx: ctx(team.kofi),
      input: {
        projectId: other.id,
        name: "Ama Owusu",
        email: AMA,
        kind: "observer",
      },
      now: NOW,
    })
    await world.accept(other.id, team.ama)
    await world.quiet()

    await askForReplacement({
      ctx: {
        ...ctx(team.kofi),
        transport: {
          name: "broken",
          send: () => Promise.reject(new Error("no connection")),
        },
      },
      input: {
        projectId: other.id,
        reason: "has_left",
        details: WRITTEN,
        name: "",
        email: "",
      },
    })
    expect(await world.bellOf(team.ama)).toEqual([])
    expect(await world.replacementsOf(other)).toHaveLength(1)
    logs.mockRestore()
  })

  it("never what somebody typed, in an email, the bell or the server's log", async () => {
    const written: unknown[] = []

    const spies = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => {
        written.push(args)
      })
    )

    await world.askTeam(team, team.esi, EFUA)
    await world.stop(team, team.lecturer)
    await world.replace(team, team.akua, typed(EFUA, { details: WRITTEN }))
    await world.decline(team, team.efua)

    const bell = await database.pool.query(
      "SELECT title, text FROM notifications"
    )

    const everything = JSON.stringify([
      written,
      bell.rows,
      world.transport().sent,
      await world.replacementLines(),
    ])

    for (const spy of spies) {
      spy.mockRestore()
    }

    expect(everything).toContain("Peeler")
    expect(everything).not.toContain(WRITTEN)
    expect(everything).not.toContain(WHY)
  })
})

describe("the log", () => {
  it("has a line for each step, by whoever took it", async () => {
    await world.askTeam(team, team.esi, {}, jan(4))
    await world.suggest(team, team.abena, EFUA, jan(5))
    await world.takeBack(team, team.kwaku, { now: jan(6) })
    await world.askTeam(team, team.esi, {}, jan(7))
    await world.refuse(team, team.akua, "Not now", { now: jan(8) })
    await world.askTeam(team, team.esi, {}, jan(11))
    await world.stop(team, team.lecturer, "", jan(12))
    await becomesStudent(team.lecturer)
    await recheck(jan(13))

    // The two of one moment are in the order of their names.
    expect(
      (await world.replacementLines())
        .toSorted(
          (one, other) =>
            +one.createdAt - +other.createdAt ||
            one.action.localeCompare(other.action)
        )
        .map(({ action, actorId, reason }) => [action, actorId, reason])
    ).toEqual([
      ["replacement_asked", team.esi, null],
      ["replacement_suggested", team.abena, null],
      ["replacement_withdrawn", team.kwaku, null],
      ["replacement_asked", team.esi, null],
      ["replacement_refused", team.akua, "Not now"],
      ["replacement_asked", team.esi, null],
      ["replacement_asked", team.lecturer, null],
      ["replacement_ended", team.lecturer, null],
      ["replacement_reason_changed", systemActor, null],
    ])
  })
})

describe("two people at once", () => {
  const messages = (results: PromiseSettledResult<unknown>[]) =>
    results.flatMap((result) =>
      result.status === "rejected" ? [String(result.reason.message)] : []
    )

  it("two requests save one", async () => {
    const results = await Promise.allSettled([
      world.askTeam(team, team.esi),
      world.askTeam(team, team.kwaku),
    ])

    expect(messages(results)).toEqual([ASKED])
    expect(await statuses()).toEqual([["choosing", null]])
  })

  it.each(["withdrawal", "replacement"])(
    "a withdrawal and a replacement save one, with the %s sent first",
    async (first) => {
      await world.askTeam(team, team.esi)

      const as = await world.seen(team.id)

      const both = [
        () =>
          world.takeBack(team, team.esi, { replacementId: as.replacementId }),
        () => world.replace(team, team.akua, typed(EFUA), { as }),
      ]

      const results = await Promise.allSettled(
        (first === "withdrawal" ? both : both.toReversed()).map((run) => run())
      )

      const [message, ...more] = messages(results)

      expect(more).toEqual([])

      const status = (await statuses())[0]![0]

      expect([status, message]).toEqual(
        status === "ended" ? ["ended", ENDED] : ["invited", CHOSEN]
      )
      expect(await world.rolesOf(team.id, team.lecturer)).toEqual(
        status === "ended" ? ["SUP"] : []
      )
    }
  )
})
