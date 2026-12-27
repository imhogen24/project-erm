import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { minutesForms, type MinutesFormCode } from "@/db/minutes-lists"
import {
  meetingMinutes,
  personProfiles,
  personProjectRoles,
  projectPhases,
  projects,
  supervisorRequests,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { screenLink } from "@/lib/minutes/record-link"
import { withoutSignOffs } from "@/lib/minutes/sign-off"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { refused, type Team } from "@/server/phases/testing"

import { saveMinutes } from "./save-minutes"
import { createMinutesWorld } from "./testing"

vi.setConfig({ testTimeout: 40_000 })

const world = createMinutesWorld()

const { database, ctx, joinAs, startMinutes, readOne, write, list } = world

const ONLY_SUPERVISOR = "Only the supervisor can set this."

const STALE = "Someone else saved these minutes. Reload to see their changes."

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const rowsNow = async (id: string, table: string, reader = team.kwaku) =>
  tableOf((await readOne(team, reader, id)).values, table)

describe("the forms", () => {
  const filled: Record<
    Exclude<MinutesFormCode, "MIN_BLANK_PAD">,
    (student: string) => JsonObject
  > = {
    MIN_DISCOVERY: () => ({
      discussion: [
        {
          topic: "Hygiene",
          minutes: 15,
          statement: "Washed daily",
          clarification: "SS304",
          scope: "DS-005",
        },
      ],
      primaryOutcome: "Four constraints",
      stakeholderNext: "Supply cassava",
      teamNext: "Write the specification",
    }),
    MIN_KICKOFF: () => ({
      goals: [
        {
          goal: "Morph matrix",
          issue: "PD-202",
          roles: "DE, CA",
          unblocker: "Three principles",
          clear: "Yes",
        },
      ],
    }),
    MIN_TEAM_SYNC: (student) => ({
      workstreams: [
        {
          member: student,
          completed: "Load balanced",
          blocker: "None",
          reference: "HND-03",
          syncStatus: "On Track",
        },
      ],
    }),
    MIN_TECH_REVIEW: () => ({
      items: [
        {
          item: "Mesh",
          minutes: 15,
          evidence: "2.8%",
          decision: "Freeze it",
          link: screenLink(DESIGN_BRIEF),
          gateStatus: "Pass",
        },
      ],
    }),
    MIN_SUPERVISOR_DEFENSE: () => ({
      questions: [
        {
          chapter: "Ch. 3",
          question: "Why?",
          response: "0.84",
          revision: "No",
        },
      ],
    }),
  }

  it("each keep what was filled in, with an ID of their own", async () => {
    const ids = {
      MIN_DISCOVERY: "DSC-01",
      MIN_KICKOFF: "KCK-01",
      MIN_TEAM_SYNC: "SYN-01",
      MIN_TECH_REVIEW: "REV-01",
      MIN_SUPERVISOR_DEFENSE: "DEF-01",
    }

    for (const form of minutesForms) {
      if (form === "MIN_BLANK_PAD") {
        continue
      }

      const id = await startMinutes(team, team.kwaku, { form })
      const values = filled[form](team.abena)
      const table = Object.keys(values)[0]!

      await write(team, team.kwaku, id, values)

      const read = await readOne(team, team.kwaku, id)

      expect(read.form.code).toBe(form)
      expect(read.values).toMatchObject(values)
      expect(tableOf(read.values, table)[0]!.id).toBe(ids[form])
    }
  })

  it("keep the IDs of the other rows when one is removed", async () => {
    const id = await startMinutes(team, team.kwaku, { form: "MIN_DISCOVERY" })

    await write(team, team.kwaku, id, {
      discussion: ["One", "Two", "Three", "Four"].map((topic) => ({ topic })),
    })

    const [one, , three, four] = await rowsNow(id, "discussion")

    await write(team, team.kwaku, id, { discussion: [one!, three!, four!] })
    await write(team, team.kwaku, id, { discussion: [one!, three!, four!, {}] })
    expect((await rowsNow(id, "discussion")).map((row) => row.id)).toEqual([
      "DSC-01",
      "DSC-03",
      "DSC-04",
      "DSC-05",
    ])
  })

  it("start on the usual one of the place", async () => {
    const usual = async (page?: string) =>
      (await list(team, team.kwaku, { page })).places.map((place) => [
        place.workbook,
        place.usual,
      ])

    expect(await usual()).toEqual([
      [null, "MIN_DISCOVERY"],
      ["02A", "MIN_DISCOVERY"],
    ])
    expect((await usual("calendar"))[0]).toEqual([null, "MIN_KICKOFF"])
    await world.setPhase(team, "02A", "in_review")
    expect((await usual())[1]).toEqual(["02A", "MIN_TECH_REVIEW"])
  })
})

describe("a pick", () => {
  it("of an issue is one of the route, and stays after the route changed", async () => {
    const id = await startMinutes(team, team.kwaku, { form: "MIN_KICKOFF" })
    const goals = (issue: string) => ({ goals: [{ goal: "Start", issue }] })

    for (const wrong of ["PR-101", "RD-101", "PD-999"]) {
      expect(
        await refused(write(team, team.kwaku, id, goals(wrong)))
      ).toContain("Pick an issue from the list.")
    }

    await write(team, team.kwaku, id, goals("PD-201"))
    await database
      .update(projects)
      .set({ serviceTrack: "AC-RD" })
      .where(eq(projects.id, team.id))

    const [row] = await rowsNow(id, "goals")

    await write(team, team.kwaku, id, { goals: [{ ...row!, clear: "Yes" }] })
    expect(await rowsNow(id, "goals")).toMatchObject([
      { issue: "PD-201", clear: "Yes" },
    ])
    // Not in a row that did not have it.
    expect(
      await refused(
        write(team, team.kwaku, id, { goals: [row!, { issue: "PD-201" }] })
      )
    ).toContain("Pick an issue from the list.")
  })

  it("of a student stays with the name and role of then once they left", async () => {
    const id = await startMinutes(team, team.kwaku, { form: "MIN_TEAM_SYNC" })
    const mentor = await joinAs(team, "Ing. Kojo Antwi", "Mentor")
    const by = (member: string) => ({ workstreams: [{ member }] })

    for (const wrong of [mentor, team.lecturer, team.yaw]) {
      expect(await refused(write(team, team.kwaku, id, by(wrong)))).toContain(
        "Pick someone from the list."
      )
    }

    await write(team, team.kwaku, id, by(team.abena))
    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.personId, team.abena))
    await write(team, team.kwaku, id, { title: "Without her" })

    const { linkNames, students } = await readOne(team, team.kwaku, id)

    expect(Object.values(linkNames)).toEqual(["AN — Abena Darkoa"])
    expect(students.map((each) => each.id)).not.toContain(team.abena)
    expect(await rowsNow(id, "workstreams")).toMatchObject([
      { member: team.abena },
    ])
  })
})

describe("the supervisor's sign-off", () => {
  const questions = ["Why?", "How?"].map((question) => ({
    chapter: "Ch. 3",
    question,
    response: "Because",
    revision: "No",
  }))

  const signOffsOf = async (id: string) =>
    (await rowsNow(id, "questions")).map(({ signOff }) => signOff)

  const keptOf = async (id: string) =>
    (
      await database
        .select()
        .from(meetingMinutes)
        .where(eq(meetingMinutes.id, id))
    )[0]!

  // The rows as they are, without their sign-offs, as a student's form sends them.
  const unsigned = async (id: string) =>
    tableOf(
      withoutSignOffs({ questions: await rowsNow(id, "questions") }),
      "questions"
    )

  const sign = async (id: string, values: string[], actor = team.lecturer) =>
    write(
      team,
      actor,
      id,
      {
        questions: (await unsigned(id)).map((row, index) => ({
          ...row,
          signOff: values[index] ?? "Pending",
        })),
      },
      team.kwaku
    )

  async function started() {
    const id = await startMinutes(team, team.kwaku, {
      form: "MIN_SUPERVISOR_DEFENSE",
    })

    await write(team, team.kwaku, id, { questions })

    return id
  }

  it("starts as Pending and is set by the supervisor, apart from the answers", async () => {
    const id = await started()

    expect(await signOffsOf(id)).toEqual(["Pending", "Pending"])
    expect((await readOne(team, team.lecturer, id)).canSign).toBe(true)
    await sign(id, ["Approved", "Revision Req"])

    const { signOffs, answers } = await keptOf(id)

    expect(await signOffsOf(id)).toEqual(["Approved", "Revision Req"])
    expect(signOffs).toEqual({
      "DEF-01": {
        value: "Approved",
        by: team.lecturer,
        at: expect.stringMatching(/^\d{4}-/),
      },
      "DEF-02": expect.objectContaining({ value: "Revision Req" }),
    })
    expect(JSON.stringify(answers)).not.toContain("signOff")
    expect(await refused(sign(id, ["Perhaps"]))).toContain(
      "Must be one of: Approved, Revision Req, Pending"
    )
  })

  it.each([
    "a student",
    "a mentor",
    "a supervisor who is not confirmed",
    "a supervisor who became a student",
    "a supervisor who is a student on the team",
  ])("cannot be set by %s", async (who) => {
    const id = await started()

    await sign(id, ["Approved"])

    let actor = team.lecturer

    if (who === "a student") {
      actor = team.esi
    } else if (who === "a mentor") {
      actor = await joinAs(team, "Ing. Kojo Antwi", "Mentor")
    } else if (who === "a supervisor who is not confirmed") {
      await database
        .update(supervisorRequests)
        .set({ status: "refused", reason: "Not a lecturer" })
        .where(eq(supervisorRequests.projectId, team.id))
    } else if (who === "a supervisor who became a student") {
      await database
        .update(personProfiles)
        .set({ persona: "student" })
        .where(eq(personProfiles.personId, team.lecturer))
    } else {
      await database
        .insert(personProjectRoles)
        .values({ projectId: team.id, personId: team.lecturer, role: "TE" })
    }

    const isWriter =
      !who.endsWith("not confirmed") && !who.endsWith("became a student")

    const before = await keptOf(id)

    // Setting one, and only carrying what is there.
    for (const values of [["Approved", "Approved"], ["Approved"]]) {
      expect(await refused(sign(id, values, actor))).toContain(
        isWriter
          ? ONLY_SUPERVISOR
          : "You can only read minutes on this project."
      )
    }

    expect(await keptOf(id)).toEqual(before)

    if (isWriter) {
      expect((await readOne(team, actor, id)).canSign).toBe(false)
    }
  })

  it.each(["chapter", "question", "response", "revision"])(
    "goes back to Pending when a student changes the %s of its row only",
    async (column) => {
      const id = await started()

      await sign(id, ["Approved", "Approved"])

      const [one, two] = await unsigned(id)

      await write(team, team.esi, id, {
        questions: [
          { ...one!, [column]: column === "revision" ? "Yes" : "New" },
          two!,
        ],
      })
      expect(await signOffsOf(id)).toEqual(["Pending", "Approved"])
      expect(Object.keys((await keptOf(id)).signOffs)).toEqual(["DEF-02"])
    }
  )

  it("stays when a student changes something else, and when the supervisor changes the row", async () => {
    const id = await started()

    await sign(id, ["Approved", "Approved"])
    await write(team, team.esi, id, {
      title: "Mock defense",
      questions: [...(await unsigned(id)), { question: "When?" }],
    })
    expect(await signOffsOf(id)).toEqual(["Approved", "Approved", "Pending"])

    const before = (await keptOf(id)).signOffs
    const rows = await rowsNow(id, "questions")

    await write(team, team.lecturer, id, {
      questions: rows.map((row) => ({ ...row, response: "Better" })),
    })
    expect(await signOffsOf(id)).toEqual(["Approved", "Approved", "Pending"])
    // Who set it, and when, stays too.
    expect((await keptOf(id)).signOffs).toEqual(before)

    // Also when the supervisor's save leaves it out.
    await write(team, team.lecturer, id, {
      questions: (await unsigned(id)).map((row) => ({
        ...row,
        response: "Better still",
      })),
    })
    expect(await rowsNow(id, "questions")).toMatchObject(
      Array.from({ length: 3 }, () => ({ response: "Better still" }))
    )
    expect(await signOffsOf(id)).toEqual(["Approved", "Approved", "Pending"])
    expect((await keptOf(id)).signOffs).toEqual(before)
  })

  it("goes with its row", async () => {
    const id = await started()

    await sign(id, ["Approved", "Revision Req"])

    const [, two] = await unsigned(id)

    await write(team, team.esi, id, { questions: [two!] })
    expect(await signOffsOf(id)).toEqual(["Revision Req"])
    expect(Object.keys((await keptOf(id)).signOffs)).toEqual(["DEF-02"])
  })

  it("counts as a save, so an older copy of someone else is refused", async () => {
    const id = await started()
    const older = await world.valuesNow(team, team.esi, id)
    const mine = await unsigned(id)

    await sign(id, ["Approved"])
    expect(
      await refused(
        saveMinutes({
          ctx: ctx(team.esi),
          input: {
            projectId: team.id,
            minutesId: id,
            values: { ...older.values, questions: mine, title: "Mine" },
            expectedSavedAt: older.savedAt,
          },
        })
      )
    ).toBe(STALE)
    expect(await signOffsOf(id)).toEqual(["Approved", "Pending"])
  })

  it("and a revision change no phase", async () => {
    await world.setPhase(team, "02A", "in_review")

    const id = await started()

    const phase = () =>
      database
        .select()
        .from(projectPhases)
        .where(
          and(
            eq(projectPhases.projectId, team.id),
            eq(projectPhases.workbook, "02A")
          )
        )

    const before = await phase()

    await write(team, team.kwaku, id, {
      questions: (await unsigned(id)).map((row) => ({
        ...row,
        revision: "Yes",
      })),
    })
    await sign(id, ["Revision Req", "Approved"])
    expect(await phase()).toEqual(before)
    expect(before[0]!.state).toBe("in_review")
  })
})
