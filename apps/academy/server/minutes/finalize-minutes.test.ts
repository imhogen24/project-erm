import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { minutesForms } from "@/db/minutes-lists"
import {
  meetingMinutes,
  people,
  personProjectRoles,
  phaseSignatures,
  supervisorRequests,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { minutesPath } from "@/lib/project-paths"
import { refused, type Team } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"

import { createFinalWorld } from "./testing-final"

vi.setConfig({ testTimeout: 40_000 })

const world = createFinalWorld()

const {
  database,
  ctx,
  joinAs,
  readOne,
  write,
  list,
  remove,
  completeDraft,
  finalize,
  approveOne,
  correct,
  setStatus,
  signOff,
  task,
  parked,
} = world

const NOT_THERE = "These minutes are not there."

const NOT_FOUND = "Page not found"

const ONLY_THREE =
  "Only the project lead, the note taker or the supervisor can finalize minutes."

const FINAL = "These minutes are final. Add a correction."

const ONLY_SUPERVISOR = "Only the supervisor can approve minutes."

const ONLY_ASSIGNEE =
  "Only its assignee, the project lead or the supervisor can change this."

const STALE = "Someone else saved these minutes. Reload to see their changes."

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const stateOf = async (minutesId: string) =>
  (
    await database
      .select({ state: meetingMinutes.state })
      .from(meetingMinutes)
      .where(eq(meetingMinutes.id, minutesId))
  )[0]!.state

const unconfirm = () =>
  database
    .update(supervisorRequests)
    .set({ status: "refused", reason: "Not a lecturer" })
    .where(eq(supervisorRequests.projectId, team.id))

const linesFor = async (person: string) =>
  (await world.bellOf(person))
    .filter(({ kind }) => kind.startsWith("minutes_"))
    .map(({ title }) => title)

// What a refused finalizing marks.
async function marksOf(minutesId: string) {
  try {
    await finalize(team, team.kwaku, minutesId)
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors
    }

    throw error
  }

  return []
}

describe("finalizing", () => {
  it.each(minutesForms)("locks a complete %s", async (form) => {
    const id = await completeDraft(team, { form })

    await finalize(team, team.kwaku, id)

    const shown = await readOne(team, team.esi, id)

    expect(shown).toMatchObject({
      state: "finalized",
      canWrite: false,
      canDelete: false,
    })
    expect(await refused(write(team, team.kwaku, id, { title: "Later" }))).toBe(
      FINAL
    )
    expect(await refused(remove(team, team.kwaku, id))).toBe(FINAL)
    expect(await refused(finalize(team, team.kwaku, id))).toBe(FINAL)
  })

  it("is for the lead, the note taker and the confirmed supervisor", async () => {
    const mentor = await joinAs(team, "Ing. Yaa Boakye", "Mentor")

    for (const actor of [team.kwaku, team.esi, team.lecturer]) {
      const id = await completeDraft(team, { actor: team.esi })

      expect(await refused(finalize(team, team.abena, id))).toBe(ONLY_THREE)
      await finalize(team, actor, id)
      expect(await stateOf(id)).toBe("finalized")
    }

    // Also where the mentor takes the notes.
    const theirs = await completeDraft(team, { actor: mentor })

    expect((await readOne(team, mentor, theirs)).values.noteTaker).toBe(mentor)
    expect(await refused(finalize(team, mentor, theirs))).toBe(ONLY_THREE)
    expect(await stateOf(theirs)).toBe("draft")
  })

  it("finds no draft for an observer, an unconfirmed supervisor or a stranger", async () => {
    const id = await completeDraft(team)
    const observer = await joinAs(team, "Kofi Asante", "Observer")

    expect(await refused(finalize(team, observer, id))).toBe(NOT_THERE)
    expect(await refused(finalize(team, team.ama, id))).toBe(NOT_FOUND)
    await unconfirm()
    expect(await refused(finalize(team, team.lecturer, id))).toBe(NOT_THERE)
    expect(await stateOf(id)).toBe("draft")
  })

  it("marks every answer that is missing or wrong, and the draft stays one", async () => {
    const id = await completeDraft(team)
    const { values } = await readOne(team, team.kwaku, id)

    const attendance = tableOf(values, "attendance").map((row, index) =>
      index === 0
        ? Object.fromEntries(
            Object.entries(row).filter(([key]) => key !== "attendance")
          )
        : row
    )

    await write(team, team.kwaku, id, {
      end: "09:00",
      facilitator: "",
      attendance,
      items: [],
      recordingLink: "http://example.com",
      tasks: [task(team.esi, { dueDate: "2026-11-01" })],
    })

    const marks = await marksOf(id)

    expect(marks.map(({ message }) => message)).toEqual(
      expect.arrayContaining([
        "Required",
        "Say whether they came.",
        "Add at least one row.",
        "The end must be after the start.",
        "Enter a web address that starts with https://.",
        "Everyone must agree before a recording is linked.",
        "The date cannot be before the meeting.",
      ])
    )
    expect(marks).toContainEqual({ field: "facilitator", message: "Required" })
    expect(await stateOf(id)).toBe("draft")
  })

  it("does not mind bad news", async () => {
    const id = await completeDraft(team, {
      form: "MIN_SUPERVISOR_DEFENSE",
      tasks: [task(team.esi, { priority: "High" })],
      parked: [parked(team.esi)],
    })

    const { values } = await readOne(team, team.kwaku, id)

    // The supervisor's save may carry the sign-offs it was read with.
    await write(team, team.lecturer, id, {
      attendance: tableOf(values, "attendance").map((row) => ({
        ...row,
        attendance: "Absent",
      })),
    })
    await finalize(team, team.kwaku, id)
    expect(await stateOf(id)).toBe("finalized")
  })

  it("leaves out the rows nobody typed in", async () => {
    const id = await completeDraft(team, {
      tasks: [{ status: "Open" }, task(team.esi)],
    })

    await finalize(team, team.kwaku, id)
    expect(
      tableOf((await readOne(team, team.esi, id)).values, "tasks").map(
        (row) => row.id
      )
    ).toEqual(["ACT-02"])
  })

  it("keeps names and roles as they were then", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)
    await database
      .update(people)
      .set({ name: "Somebody Else" })
      .where(eq(people.id, team.kwaku))
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.personId, team.esi)
        )
      )

    const { others, final } = await readOne(team, team.abena, id)

    expect(final?.signedOff.map(({ person }) => person)).toEqual([
      "Kwaku Boateng (PL)",
      "Kwaku Boateng (PL)",
      "Dr. K. Mensah-Bonsu",
    ])
    expect(others).toContainEqual({ id: team.esi, label: "Esi Mansah (DE)" })
  })

  it("refuses a copy that was not the one on the screen", async () => {
    const id = await completeDraft(team)
    const seen = await world.savedAtOf(team, id)

    await write(team, team.esi, id, { title: "Changed meanwhile" })
    expect(await refused(finalize(team, team.kwaku, id, seen))).toBe(STALE)
    expect(await stateOf(id)).toBe("draft")
  })

  it("saves one of two who finalize, or approve, at once", async () => {
    const id = await completeDraft(team)
    const seen = await world.savedAtOf(team, id)

    const both = await Promise.allSettled([
      finalize(team, team.kwaku, id, seen),
      finalize(team, team.lecturer, id, seen),
    ])

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])

    const twice = await Promise.allSettled([
      approveOne(team, team.lecturer, id),
      approveOne(team, team.lecturer, id),
    ])

    expect(twice.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    // One line for the start, the saves' own, and one for each step.
    expect(
      (await world.auditOf(team)).filter(({ field }) =>
        field?.endsWith(".state")
      )
    ).toHaveLength(2)
  })

  it("never locks a draft saved at the same moment unseen", async () => {
    const id = await completeDraft(team)
    const seen = await world.savedAtOf(team, id)

    const [final, saved] = await Promise.allSettled([
      finalize(team, team.kwaku, id, seen),
      write(team, team.esi, id, { title: "At the same moment" }),
    ])

    const { values, state } = await readOne(team, team.kwaku, id)

    expect([final.status, saved.status].toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect({ state, title: values.title }).toEqual(
      final.status === "fulfilled"
        ? { state: "finalized", title: "AG-1 Review" }
        : { state: "draft", title: "At the same moment" }
    )
  })
})

describe("approving", () => {
  it("is only for the confirmed supervisor of the moment", async () => {
    const id = await completeDraft(team)
    const mentor = await joinAs(team, "Ing. Yaa Boakye", "Mentor")
    const observer = await joinAs(team, "Kofi Asante", "Observer")

    await finalize(team, team.kwaku, id)

    for (const actor of [team.kwaku, team.esi, mentor, observer]) {
      expect(await refused(approveOne(team, actor, id))).toBe(ONLY_SUPERVISOR)
    }

    expect(await refused(approveOne(team, team.ama, id))).toBe(NOT_FOUND)
    await unconfirm()
    expect(await refused(approveOne(team, team.lecturer, id))).toBe(
      ONLY_SUPERVISOR
    )
    expect(await stateOf(id)).toBe("finalized")
  })

  it("is not for a supervisor who became a student or was replaced", async () => {
    const id = await completeDraft(team)

    await finalize(team, team.kwaku, id)
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.lecturer, role: "TE" })
    expect(await refused(approveOne(team, team.lecturer, id))).toBe(
      ONLY_SUPERVISOR
    )
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.personId, team.lecturer)
        )
      )
    expect(await refused(approveOne(team, team.lecturer, id))).toBe(NOT_FOUND)
    expect(await stateOf(id)).toBe("finalized")
  })

  it("is refused for a draft, another form and a second time", async () => {
    const huddle = await completeDraft(team, { form: "MIN_TEAM_SYNC" })
    const review = await completeDraft(team)

    expect(await refused(approveOne(team, team.lecturer, review))).toBe(
      "These minutes are not final yet."
    )
    await finalize(team, team.kwaku, huddle)
    await finalize(team, team.kwaku, review)
    expect(await refused(approveOne(team, team.lecturer, huddle))).toBe(
      "These minutes need no approval."
    )
    await approveOne(team, team.lecturer, review)
    expect(await refused(approveOne(team, team.lecturer, review))).toBe(
      "These minutes were already approved."
    )
    expect((await readOne(team, team.esi, review)).final?.signedOff[2]).toEqual(
      {
        role: "Supervisor",
        person: "Dr. K. Mensah-Bonsu",
        decision: "Approved",
        date: new Date().toISOString().slice(0, 10),
      }
    )
  })

  it("waits for every open task with high priority", async () => {
    const id = await completeDraft(team, {
      tasks: [task(team.esi, { priority: "High" }), task(team.esi)],
    })

    await finalize(team, team.kwaku, id)
    expect(await refused(approveOne(team, team.lecturer, id))).toBe(
      "ACT-01 has high priority and is still open."
    )
    await setStatus(team, team.esi, id, "ACT-01", "Resolved")
    await approveOne(team, team.lecturer, id)
    expect(await stateOf(id)).toBe("approved")
  })

  it("waits for each sign-off, which only the supervisor sets until then", async () => {
    const id = await completeDraft(team, { form: "MIN_SUPERVISOR_DEFENSE" })

    await finalize(team, team.kwaku, id)
    expect(await refused(approveOne(team, team.lecturer, id))).toBe(
      "Answer DEF-01 first."
    )
    expect(await refused(signOff(team, team.kwaku, id, "Approved"))).toBe(
      "Only the supervisor can set this."
    )
    await signOff(team, team.lecturer, id, "Revision Req")
    await approveOne(team, team.lecturer, id)
    expect(
      await refused(
        signOff(team, team.lecturer, id, "Approved", { seen: "Revision Req" })
      )
    ).toBe("These minutes were already approved.")
    expect(
      tableOf((await readOne(team, team.esi, id)).values, "questions")[0]
    ).toMatchObject({ signOff: "Revision Req" })
  })

  it("changes no phase, record or signature, and neither does finalizing", async () => {
    await world.submitted(team)

    const now = async () => ({
      signatures: await database
        .select()
        .from(phaseSignatures)
        .orderBy(phaseSignatures.role),
      records: await world.records(team),
      state: await world.phaseState(team),
    })

    const before = await now()
    const id = await completeDraft(team)

    await finalize(team, team.kwaku, id)
    await approveOne(team, team.lecturer, id)
    expect(before.state).toBe("in_review")
    expect(await now()).toEqual(before)
  })
})

describe("a correction", () => {
  it("adds a note under the text, which stays", async () => {
    const id = await completeDraft(team)

    await finalize(team, team.kwaku, id)

    const { values } = await readOne(team, team.esi, id)

    await correct(team, team.esi, id, "  First note  ")
    await approveOne(team, team.lecturer, id)
    await correct(team, team.lecturer, id, "Second note")

    const after = await readOne(team, team.esi, id)

    expect(after.values).toEqual(values)
    expect(
      after.final?.corrections.map(({ text, person }) => [text, person])
    ).toEqual([
      ["First note", "Esi Mansah (DE)"],
      ["Second note", "Dr. K. Mensah-Bonsu (SUP)"],
    ])
  })

  it("is refused where it may not be", async () => {
    const id = await completeDraft(team)
    const mentor = await joinAs(team, "Ing. Yaa Boakye", "Mentor")
    const observer = await joinAs(team, "Kofi Asante", "Observer")

    expect(await refused(correct(team, team.kwaku, id))).toBe(
      "These minutes are a draft. Change the text itself."
    )
    await finalize(team, team.kwaku, id)

    for (const actor of [mentor, observer]) {
      expect(await refused(correct(team, actor, id))).toBe(
        "You can only read minutes on this project."
      )
    }

    expect(await refused(correct(team, team.esi, id, "   "))).toBe(
      "Write the correction first."
    )
    expect(await refused(correct(team, team.esi, id, "a".repeat(2001)))).toBe(
      "Use at most 2,000 characters."
    )
    await approveOne(team, team.lecturer, id)
    expect(await refused(correct(team, team.kwaku, id))).toBe(
      "Only the supervisor can correct approved minutes."
    )
    await world.setPhase(team, "02A", "approved")
    expect(await refused(correct(team, team.lecturer, id))).toBe(
      "This phase is approved, so its minutes stay as they are."
    )
  })
})

describe("a status", () => {
  it("is for its person, the lead and the supervisor", async () => {
    const id = await completeDraft(team, {
      tasks: [task(team.esi)],
      parked: [parked(team.abena)],
    })

    const mentor = await joinAs(team, "Ing. Yaa Boakye", "Mentor")
    const observer = await joinAs(team, "Kofi Asante", "Observer")

    await finalize(team, team.kwaku, id)

    for (const actor of [team.abena, mentor, observer]) {
      expect(
        await refused(setStatus(team, actor, id, "ACT-01", "Resolved"))
      ).toBe(ONLY_ASSIGNEE)
    }

    await setStatus(team, team.abena, id, "PRK-01", "Resolved")
    await setStatus(team, team.esi, id, "ACT-01", "In progress")
    await setStatus(team, team.kwaku, id, "ACT-01", "Resolved", "In progress")
    await setStatus(team, team.lecturer, id, "ACT-01", "Open", "Resolved")
    await unconfirm()
    expect(
      await refused(setStatus(team, team.lecturer, id, "ACT-01", "Resolved"))
    ).toBe(ONLY_ASSIGNEE)
  })

  it("keeps who resolved it and when, and forgets it once it is open again", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)

    const row = async () =>
      (
        await database.pool.query(
          "SELECT resolved_by, resolved_at FROM meeting_minutes_items WHERE minutes_id = $1",
          [id]
        )
      ).rows[0]

    await setStatus(team, team.esi, id, "ACT-01", "Resolved")
    expect(await row()).toEqual({
      resolved_by: team.esi,
      resolved_at: expect.any(Date),
    })
    await setStatus(team, team.esi, id, "ACT-01", "In progress", "Resolved")
    expect(await row()).toEqual({ resolved_by: null, resolved_at: null })
  })

  it("tells whoever picked on an older page what it is now", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)
    await setStatus(team, team.esi, id, "ACT-01", "Resolved")
    expect(
      await refused(setStatus(team, team.kwaku, id, "ACT-01", "In progress"))
    ).toBe("Someone else set this to Resolved.")
    expect(
      await refused(setStatus(team, team.kwaku, id, "DEC-01", "Resolved"))
    ).toBe("This row is not there.")
  })
})

describe("once the phase moves on", () => {
  const steps = async () => {
    const make = (form: "MIN_TECH_REVIEW" | "MIN_SUPERVISOR_DEFENSE") =>
      completeDraft(team, { form, tasks: [task(team.esi)] })

    const draft = await make("MIN_TECH_REVIEW")
    const final = await make("MIN_TECH_REVIEW")
    const defense = await make("MIN_SUPERVISOR_DEFENSE")

    await finalize(team, team.kwaku, final)
    await finalize(team, team.kwaku, defense)

    return {
      final,
      changes: [
        () => finalize(team, team.kwaku, draft),
        () => signOff(team, team.lecturer, defense, "Approved"),
        () => setStatus(team, team.esi, final, "ACT-01", "Resolved"),
        () => approveOne(team, team.lecturer, final),
      ],
    }
  }

  it.each(["open", "in_review", "approved", "skipped"] as const)(
    "%s, all but a correction goes on",
    async (state) => {
      const { final, changes } = await steps()

      await world.setPhase(team, "02A", state)

      const [corrected] = await Promise.allSettled([
        correct(team, team.kwaku, final),
      ])

      expect(corrected.status).toBe(
        state === "open" || state === "in_review" ? "fulfilled" : "rejected"
      )

      for (const change of changes) {
        await change()
      }
    }
  )

  it.each([
    [
      "final approval",
      "This project has its final approval, so it cannot change.",
      () => world.setPhase(team, "02G", "approved"),
    ],
    [
      "closed",
      "This project is closed.",
      () =>
        closeProject({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, reason: "The team stopped." },
        }),
    ],
  ])("%s, minutes are only read", async (_name, message, end) => {
    const { final, changes } = await steps()

    await end()

    for (const change of [
      ...changes,
      () => correct(team, team.lecturer, final),
    ]) {
      expect(await refused(change())).toBe(message)
    }

    expect((await readOne(team, team.esi, final)).state).toBe("finalized")
  })

  it("lets minutes of the setup be finalized, and not corrected, after it", async () => {
    await database.pool.query(
      "DELETE FROM project_phases WHERE project_id = $1",
      [team.id]
    )

    const input = { workbook: null, form: "MIN_KICKOFF" } as const
    const during = await completeDraft(team, input)
    const after = await completeDraft(team, input)

    await finalize(team, team.kwaku, during)
    await correct(team, team.kwaku, during)
    await world.setPhase(team, "02A", "open")
    await finalize(team, team.kwaku, after)
    expect(await refused(correct(team, team.kwaku, after))).toBe(
      "The setup is done, so its minutes stay as they are."
    )
  })
})

describe("the bell", () => {
  it("has one line for each person, the first that fits", async () => {
    const id = await completeDraft(team, {
      title: "AG-4 Review",
      tasks: [
        task(team.esi),
        task(team.esi),
        task(team.esi, { status: "Resolved" }),
        task(team.lecturer),
        task(team.kwaku),
      ],
    })

    await finalize(team, team.kwaku, id)

    expect(await linesFor(team.kwaku)).toEqual([])
    expect(await linesFor(team.esi)).toEqual(["2 tasks for you in AG-4 Review"])
    expect(await linesFor(team.abena)).toEqual([
      "Minutes are final: AG-4 Review",
    ])
    expect(await linesFor(team.lecturer)).toEqual([
      "Minutes wait for your approval: AG-4 Review",
    ])
    expect(
      (await world.bellOf(team.abena)).find(
        ({ kind }) => kind === "minutes_final"
      )
    ).toMatchObject({
      text: expect.any(String),
      path: minutesPath(team.id, id),
    })
  })

  it("tells of an approval and a correction, and clears what waited", async () => {
    const id = await completeDraft(team, { title: "AG-4 Review" })

    await finalize(team, team.kwaku, id)

    const waiting = async () =>
      (
        await database.pool.query(
          "SELECT 1 FROM notifications WHERE kind = 'minutes_to_approve' AND read_at IS NULL"
        )
      ).rowCount

    expect(await waiting()).toBe(1)
    await approveOne(team, team.lecturer, id)
    expect(await waiting()).toBe(0)
    await correct(team, team.lecturer, id)
    expect(await linesFor(team.esi)).toEqual([
      "Minutes are final: AG-4 Review",
      "Minutes approved: AG-4 Review",
      "Correction to AG-4 Review",
    ])
    expect(await linesFor(team.lecturer)).toEqual([
      "Minutes wait for your approval: AG-4 Review",
    ])
  })
})

it("shows the state in the list", async () => {
  const id = await completeDraft(team)

  await finalize(team, team.kwaku, id)
  await approveOne(team, team.lecturer, id)
  expect((await list(team, team.esi)).minutes).toMatchObject([
    { id, state: "approved" },
  ])
})
