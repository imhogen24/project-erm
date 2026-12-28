import type { JsonValue } from "@imhogen/engine/db/schema"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { addComment } from "@imhogen/engine/comments/comments"
import { toolRecords } from "@imhogen/engine/db/schema"
import { and, asc, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  notifications,
  personProjectRoles,
  personProfiles,
  phaseSubmissions,
  projectPhases,
  supervisorRequests,
  type ServiceTrack,
} from "@/db/schema"
import type { ProjectOutput } from "@/db/project-lists"
import { phasePath } from "@/lib/project-paths"
import { phaseAfter, routes } from "@/lib/project-routes"
import { seededScreens } from "@/scripts/db/seed-data"
import { NOW } from "@/server/projects/testing"
import { listMyProjects } from "@/server/projects/list-projects"

import { approvePhase, sendBackPhase } from "./decide-phase"
import { BRIEF, createReviewWorld, refused, type Team } from "./testing"
import { submitThesis } from "./testing-thesis"
import { DESIGN_BRIEF, MASTER_BOM, ORGANS, TRANSFORMATION } from "@/lib/tool-id"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const submitted = world.once(async () => {
  const made = await world.setUp()

  await world.submitted(made)
  await world.quiet()

  return made
})

beforeEach(async () => {
  team = await submitted()
})

afterAll(async () => {
  await database.pool.end()
})

const DECIDED = "This phase was already decided."

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const readAtOf = async (personId: string) =>
  (
    await database
      .select({ kind: notifications.kind, readAt: notifications.readAt })
      .from(notifications)
      .where(eq(notifications.personId, personId))
      .orderBy(asc(notifications.createdAt))
  ).map(({ kind, readAt }) => [kind, readAt !== null])

describe("sending back", () => {
  it("makes every screen a draft again, with the comment above it", async () => {
    await world.sendBack(team, team.lecturer, "  Compare a second motor.  ")

    expect(await world.phaseState(team)).toBe("open")

    for (const { id, state } of await world.records(team)) {
      expect(state).toBe("draft")
      expect(await sentBackReason(database, { id, state })).toBe(
        "Compare a second motor."
      )
    }

    const view = await world.view(team, team.kwaku)

    expect(view.state).toBe("sent_back")
    // The answers stay, the signatures do not count though nothing was edited.
    expect(view.releases.every(({ isChecked }) => isChecked)).toBe(true)
    expect(view.isReadyToSubmit).toBe(false)
    expect(
      view.signOffs.map(({ key, decision, isChanged }) => [
        key,
        decision,
        isChanged,
      ])
    ).toEqual([
      ["PL", "Pending", false],
      ["DE", "Pending", false],
      ["AN", "Pending", false],
      ["SUP", "Revision Required", false],
    ])
    expect(view.signOffs[3]).toMatchObject({
      comment: "Compare a second motor.",
      date: NOW,
    })
    expect(view.reviews).toMatchObject([
      {
        submittedBy: "Kwaku Boateng",
        decision: "sent_back",
        decidedBy: "Dr. K. Mensah-Bonsu",
        comment: "Compare a second motor.",
      },
    ])
    expect(await refused(world.submit(team, team.kwaku))).toBe(
      "This phase cannot be submitted yet."
    )
    // They stay with the submission they went with.
    expect(await world.signatures(team)).toHaveLength(3)
  })

  it("leaves a screen that is a draft as it is", async () => {
    // As a chapter that was left out when the phase was submitted, and is needed again.
    const { id } = (await world.records(team)).find(
      ({ toolId }) => toolId === DESIGN_BRIEF
    )!

    await database
      .update(toolRecords)
      .set({ state: "draft" })
      .where(eq(toolRecords.id, id))

    const [before] = await database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.id, id))

    await world.sendBack(team, team.lecturer, "Write the chapter again.")
    expect(await world.phaseState(team)).toBe("open")
    expect(
      (await world.records(team)).every(({ state }) => state === "draft")
    ).toBe(true)
    expect(
      await database.select().from(toolRecords).where(eq(toolRecords.id, id))
    ).toEqual([before])
  })

  it("needs a comment, of at most 2,000 characters", async () => {
    expect(await refused(world.sendBack(team, team.lecturer, "  "))).toContain(
      "Say what needs changing."
    )
    expect(
      await refused(world.sendBack(team, team.lecturer, "x".repeat(2001)))
    ).toContain("Use at most 2000 characters.")
    expect(await world.phaseState(team)).toBe("in_review")
  })

  it("is not what a comment on a screen does", async () => {
    const [record] = await world.records(team)

    await addComment({
      ctx: ctx(team.lecturer),
      input: { recordId: record!.id, body: "Change this" },
    })

    expect(await world.phaseState(team)).toBe("in_review")
  })

  it("tells every student in the bell, and the leader by email too", async () => {
    await world.sendBack(team, team.lecturer)

    const told = {
      kind: "phase_sent_back",
      title: "P1 of Peeler was sent back",
      text: "Compare a second motor.",
      path: phasePath(team.id, "02A"),
    }

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([told])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([
      ["student.lead@university.example", "P1 of Peeler was sent back"],
    ])
  })

  it("can be followed by a second round, and the reviews are newest first", async () => {
    await world.sendBack(team, team.lecturer, "First")
    await world.signAll(team)

    const later = new Date(NOW.getTime() + 60_000)

    await world.submit(team, team.esi, later)

    expect((await world.view(team, team.kwaku)).state).toBe("in_review")
    await world.sendBack(team, team.lecturer, "Second", later)

    expect(
      (await world.view(team, team.kwaku)).reviews.map(
        ({ comment, submittedBy }) => [comment, submittedBy]
      )
    ).toEqual([
      ["Second", "Esi Mansah"],
      ["First", "Kwaku Boateng"],
    ])
  })
})

describe("approving", () => {
  it("locks every screen, issues the release list and opens the next phase, last", async () => {
    await world.approve(team, team.lecturer)

    expect(await world.statesOf(team)).toEqual(
      seededScreens[0]!.records.map(({ toolId }) => [toolId, "locked"])
    )
    expect(await world.phaseState(team)).toBe("approved")
    expect(await world.phaseState(team, "02B")).toBe("open")
    expect((await world.submissions(team))[0]).toMatchObject({
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: NOW,
      comment: null,
    })

    const view = await world.view(team, team.kwaku)

    expect(view.state).toBe("approved")
    expect(view.signOffs.map(({ decision }) => decision)).toEqual([
      "Approved",
      "Approved",
      "Approved",
      "Approved",
    ])
    expect(view.may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: false,
      approve: false,
    })

    const told = {
      kind: "phase_approved",
      title: "P1 is approved. P2 is open",
      text: "Peeler",
      path: phasePath(team.id, "02A"),
    }

    // One line each, and none for each screen that opened.
    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([told])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([
      ["student.lead@university.example", "P1 of Peeler is approved"],
    ])
  })

  it("is refused by a limit that changed since, naming the check", async () => {
    await world.submitParts(team)
    await world.setLimit(team, "budget_cap", "4000")

    const approve = () =>
      refused(world.approve(team, team.lecturer, { workbook: "02E" }))

    const FAILS =
      "This phase cannot be approved: G-5.2 The parts cost GHS 4,125, GHS 125 over the budget cap."

    expect(await approve()).toBe(FAILS)
    expect(await world.phaseState(team, "02E")).toBe("in_review")
    expect(await world.statesOf(team)).toContainEqual([MASTER_BOM, "submitted"])

    await world.setLimit(team, "budget_cap", "4200")
    expect(await approve()).toBe("it was not refused")
  })

  it("keeps what it was based on, whatever a limit says later", async () => {
    await world.submitParts(team)
    await world.setLimit(team, "budget_cap", "4500")
    await world.approve(team, team.lecturer, { workbook: "02E" })

    const view = () => world.view(team, team.kwaku, "02E")
    const { checks } = await view()

    expect(checks.find(({ id }) => id === "G-5.2")).toMatchObject({
      needed: "At most GHS 4,500",
      note: "375 below the cap",
    })
    await world.setLimit(team, "budget_cap", "4000")

    expect((await view()).checks).toEqual(checks)
    expect(
      (await world.submissions(team)).find(
        ({ workbook }) => workbook === "02E"
      )!.limitValues
    ).toMatchObject({ budget_cap: 4500 })
    expect(await world.phaseState(team, "02E")).toBe("approved")
  })

  it("does not wait for someone who left the team after signing", async () => {
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "AN")
        )
      )

    expect(await refused(world.approve(team, team.lecturer))).toBe(
      "it was not refused"
    )
    expect(
      (await world.view(team, team.kwaku)).signOffs.find(
        ({ key }) => key === "AN"
      )
    ).toMatchObject({ names: ["Abena Darkoa"], decision: "Approved" })
  })

  it("opens a second phase that cannot be submitted while a screen is empty", async () => {
    await world.approve(team, team.lecturer)

    const screens = async () =>
      (await world.view(team, team.kwaku, "02B")).screens.map(
        ({ state, wrong }) => [state, wrong]
      )

    const submit = () => refused(world.submit(team, team.kwaku, NOW, "02B"))

    expect(await screens()).toEqual(
      Array.from({ length: 6 }, () => ["notStarted", 0])
    )
    expect(await submit()).toBe("This phase cannot be submitted yet.")

    await world.fillConcepts(team)
    expect(await screens()).toEqual(
      Array.from({ length: 6 }, () => ["draft", 0])
    )

    let schematic: JsonValue = null

    await world.edit(
      team,
      team.kwaku,
      ORGANS,
      ({ organSchematic, ...rest }) => {
        schematic = organSchematic!

        return rest
      }
    )
    expect((await screens()).at(-1)).toEqual(["draft", 1])
    expect(await submit()).toBe("This phase cannot be submitted yet.")

    await world.edit(team, team.kwaku, ORGANS, (payload) => ({
      ...payload,
      organSchematic: schematic,
    }))
    await world.signAll(team, "02B")
    await submit()
    expect(await world.phaseState(team, "02B")).toBe("in_review")
    // Fixed as it was submitted.
    expect(
      (await world.records(team)).find(
        ({ toolId }) => toolId === TRANSFORMATION
      )?.payload
    ).toMatchObject({ primaryObjective: BRIEF.primaryObjective })
  })
})

describe("who may decide", () => {
  const all = (actor: string) =>
    Promise.all([
      refused(world.approve(team, actor)),
      refused(world.sendBack(team, actor)),
      refused(
        world.setLimit({ ...team, lecturer: actor }, "budget_cap", "9000")
      ),
    ])

  const none = [UNCONFIRMED, UNCONFIRMED, UNCONFIRMED]

  it("is no student, and nobody who only reads", async () => {
    const observer = await world.addPerson("Observer", "o@x.example")

    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: observer, role: "Observer" })

    for (const actor of [team.kwaku, team.esi, observer]) {
      expect(await all(actor)).toEqual(none)
    }

    expect(await all(team.ama)).toEqual([
      "Page not found",
      "Page not found",
      "Page not found",
    ])
    expect(await world.phaseState(team)).toBe("in_review")
  })

  it("is no supervisor who is not confirmed", async () => {
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))

    expect(await all(team.lecturer)).toEqual(none)
    expect((await world.view(team, team.lecturer)).may.decide).toBe(false)
  })

  it("is no supervisor who became a student since", async () => {
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))

    expect(await all(team.lecturer)).toEqual(none)
    expect((await world.view(team, team.lecturer)).may.decide).toBe(false)
  })

  it("is nobody who is a student on the team, whatever else they hold", async () => {
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.lecturer, role: "TE" })

    expect(await all(team.lecturer)).toEqual(none)
  })
})

describe("two decisions", () => {
  it("at once save one", async () => {
    const answers = await Promise.all([
      refused(world.approve(team, team.lecturer)),
      refused(world.sendBack(team, team.lecturer)),
    ])

    expect(answers.toSorted()).toEqual([DECIDED, "it was not refused"])
    expect(
      (await world.submissions(team)).filter(({ decision }) => decision)
    ).toHaveLength(1)
  })

  it("never decide a submission the page did not show", async () => {
    const [{ id: submissionId } = { id: "" }] = await world.submissions(team)

    await world.sendBack(team, team.lecturer)
    await world.signAll(team)
    await world.submit(team, team.kwaku, new Date(NOW.getTime() + 1000))

    const input = { projectId: team.id, workbook: "02A", submissionId }

    expect(
      await refused(approvePhase({ ctx: ctx(team.lecturer), input }))
    ).toBe(DECIDED)
    expect(
      await refused(
        sendBackPhase({
          ctx: ctx(team.lecturer),
          input: { ...input, reason: "Again" },
        })
      )
    ).toBe(DECIDED)
    expect(await world.phaseState(team)).toBe("in_review")
  })
})

describe("the supervisor's bell line about a submission", () => {
  it.each(["sendBack", "approve"] as const)(
    "is read once they %s it",
    async (decision) => {
      await world.sendBack(team, team.lecturer)
      await world.signAll(team)
      await world.quiet()
      await world.submit(team, team.kwaku)
      expect(await readAtOf(team.lecturer)).toEqual([
        ["phase_submitted", false],
      ])

      await world[decision](team, team.lecturer)

      expect(await readAtOf(team.lecturer)).toEqual([["phase_submitted", true]])
    }
  )
})

describe("the order of the phases", () => {
  it.each<[ProjectOutput, ServiceTrack, string[]]>([
    ["machine", "AC-PD", ["02A", "02B", "02C", "02D", "02E", "02F", "02G"]],
    ["existing_process", "AC-PR-A", ["03A", "03B", "03F", "03G", "03H"]],
    ["new_line", "AC-PR-B", ["03C", "03D", "03E", "03F", "03G", "03H"]],
    [
      "research",
      "AC-RD",
      ["04A", "04B", "04C", "04D", "04E", "04F", "04G", "04H"],
    ],
  ])(
    "of %s: each approval opens the next, and the last none",
    async (output, track, expected) => {
      await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

      const id = await world.start(team.kwaku, team.workspace, {
        title: "Second",
        output,
        ...(output === "research" ? { researchFirst: "" } : undefined),
      })

      await world.makeReady(id, team.kwaku, team.lecturer)
      await world.quiet()

      const opened = async () =>
        (
          await database
            .select()
            .from(projectPhases)
            .where(eq(projectPhases.projectId, id))
            .orderBy(asc(projectPhases.openedAt))
        ).map(({ workbook }) => workbook)

      for (const [index, workbook] of routes[track].phases
        .map((phase) => phase.workbook)
        .entries()) {
        expect(await opened()).toEqual(expected.slice(0, index + 1))

        // As if submitted: the screens of most of these phases are not filled in.
        await database.insert(phaseSubmissions).values({
          projectId: id,
          workbook,
          submittedBy: team.kwaku,
          submittedAt: NOW,
          checkResults: [],
          limitValues: {},
        })
        await database
          .update(projectPhases)
          .set({ state: "in_review" })
          .where(
            and(
              eq(projectPhases.projectId, id),
              eq(projectPhases.workbook, workbook)
            )
          )

        const hasScreens = [
          "02A",
          "02B",
          "02D",
          "02E",
          "02F",
          "02C",
          "03A",
          "03B",
          "03C",
          "03D",
          "03E",
          "03F",
          "03G",
          "04A",
          "04B",
          "04C",
          "04D",
          "04E",
          "04F",
          "04G",
        ].includes(workbook)

        if (hasScreens) {
          // Its screens would have to be filled in first.
          await database
            .update(phaseSubmissions)
            .set({
              decision: "approved",
              decidedBy: team.lecturer,
              decidedAt: NOW,
            })
            .where(
              and(
                eq(phaseSubmissions.projectId, id),
                eq(phaseSubmissions.workbook, workbook)
              )
            )

          await database
            .update(projectPhases)
            .set({ state: "approved", approvedAt: NOW })
            .where(
              and(
                eq(projectPhases.projectId, id),
                eq(projectPhases.workbook, workbook)
              )
            )

          const next = phaseAfter(track, workbook)!

          await database.insert(projectPhases).values({
            projectId: id,
            workbook: next.workbook,
            openedAt: new Date(NOW.getTime() + (index + 1) * 1000),
          })

          continue
        }

        await submitThesis(database, {
          projectId: id,
          track,
          workbook,
          by: team.kwaku,
          at: NOW,
        })
        await world.approve({ id }, team.lecturer, {
          workbook,
          now: new Date(NOW.getTime() + (index + 1) * 1000),
        })
      }

      expect(await opened()).toEqual(expected)

      const last = routes[track].phases.at(-1)!

      expect(await world.bellOf(team.kwaku)).toContainEqual(
        expect.objectContaining({
          title: `P${last.number} is approved. The project is finished`,
        })
      )
    }
  )
})

describe("a project's tile", () => {
  const phaseOnTile = async () => {
    const [project] = await listMyProjects({
      ctx: ctx(team.kwaku),
      input: {},
    })

    return project!.phase
  }

  it("names the newest phase and where it stands", async () => {
    expect(await phaseOnTile()).toEqual({ number: 1, state: "in_review" })

    await world.sendBack(team, team.lecturer)
    expect(await phaseOnTile()).toEqual({ number: 1, state: "sent_back" })

    await world.signAll(team)
    await world.submit(team, team.kwaku, new Date(NOW.getTime() + 1000))
    // Later than the first phase opened, as approvals are.
    await world.approve(team, team.lecturer, {
      now: new Date(NOW.getTime() + 2000),
    })
    expect(await phaseOnTile()).toEqual({ number: 2, state: "open" })
  })
})
