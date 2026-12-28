import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  notifications,
  personProfiles,
  personProjectRoles,
  phaseChangeRequests,
  phaseSubmissions,
  phaseVersionRecords,
  phaseVersions,
  projectDetails,
  projectPhases,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phasePath } from "@/lib/project-paths"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { closeProject } from "@/server/projects/close-project"
import { listMyProjects } from "@/server/projects/list-projects"
import { NOW } from "@/server/projects/testing"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"
import { liveColumnOptionsOf } from "@imhogen/engine/records/options-from"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"

import { askForChangeIn } from "./ask-change"
import { phaseStatesOf } from "./phase-states"
import { countReviews, listReviews } from "./read-reviews"
import {
  createReviewWorld,
  refused,
  BRIEF,
  withCell,
  type Team,
} from "./testing"
import { submitThesis } from "./testing-thesis"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const SCREENS = [
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  SYSTEM_REQS,
  ENV_REG_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  CYCLE_PLAN,
]

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const REASON = "The mill needs 180 kg/hr."

const DONE = "it was not refused"

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const DECIDED = "This request was already decided."

const WITHDRAWN = "This request was withdrawn."

const REQUESTED = "A change to this phase was already requested."

const HELD = "P1 is open for a change. It must be approved again first."

const approved = world.once(async () => {
  const made = await world.setUp()

  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.quiet()

  return made
})

beforeEach(async () => {
  team = await approved()
})

afterAll(async () => {
  await database.pool.end()
})

const versions = () =>
  database
    .select({ number: phaseVersions.number, id: phaseVersions.id })
    .from(phaseVersions)
    .where(eq(phaseVersions.projectId, team.id))
    .orderBy(phaseVersions.number)

const numbers = async () => (await versions()).map(({ number }) => number)

const view = (actor = team.kwaku, workbook = "02A") =>
  world.view(team, actor, workbook)

// The first phase open for a change.
async function reopened() {
  await world.ask(team, team.kwaku, { now: at(2) })
  await world.reopen(team, team.lecturer, at(3))
}

async function changedAgain(minutes: number) {
  await world.submitAgain(team, at(minutes))
  await world.approve(team, team.lecturer, { now: at(minutes + 1) })
}

async function secondPhaseReady() {
  await world.fillConcepts(team)
  await world.signAll(team, "02B")
}

async function addPersonAs(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role}@x.example`.toLowerCase()
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: team.id, role })

  return personId
}

// Puts a phase in a state without what leads there, most have no screens yet.
const putPhase = (
  workbook: Workbook,
  state: "open" | "in_review" | "approved"
) =>
  database
    .insert(projectPhases)
    .values({
      projectId: team.id,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: NOW,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: NOW },
    })

// The same, approved as a team's phase is: submitted first.
async function putApproved(workbook: Workbook) {
  await putPhase(workbook, "approved")
  await database.insert(phaseSubmissions).values({
    projectId: team.id,
    workbook,
    submittedBy: team.kwaku,
    submittedAt: NOW,
    checkResults: [],
    limitValues: {},
    decision: "approved",
    decidedBy: team.lecturer,
    decidedAt: NOW,
  })
}

async function lastPhaseInReview() {
  for (const workbook of ["02B", "02C", "02D", "02E", "02F"] as const) {
    await putApproved(workbook)
  }

  await putPhase("02G", "in_review")
  await database.insert(phaseSubmissions).values({
    projectId: team.id,
    workbook: "02G",
    submittedBy: team.kwaku,
    submittedAt: NOW,
    checkResults: [],
    limitValues: {},
  })
  await submitThesis(database, {
    projectId: team.id,
    track: "AC-PD",
    workbook: "02G",
    by: team.kwaku,
    at: NOW,
  })
  // Its closing fee is settled.
  await database.transaction((transaction) =>
    unlockCleanCopy(transaction, team.id)
  )
}

const unread = async (kind: "phase_change_requested") =>
  (
    await database
      .select()
      .from(notifications)
      .where(and(eq(notifications.kind, kind), isNull(notifications.readAt)))
  ).length

const changeLines = async () =>
  (await world.auditLines(team.id))
    .filter(({ field }) => field === "change_request")
    .map(({ action, oldValue, newValue }) => [action, oldValue, newValue])

describe("asking for a change", () => {
  it("is for any student, and the phase stays approved and locked", async () => {
    await world.ask(team, team.abena, {
      reason: `  ${REASON}  `,
      screens: [MASTER_SPEC, DESIGN_BRIEF, MASTER_SPEC],
      affectedIds: " DS-014 ",
      now: at(2),
    })

    expect(await world.requests(team)).toMatchObject([
      {
        workbook: "02A",
        reason: REASON,
        screens: [DESIGN_BRIEF, MASTER_SPEC],
        affectedIds: "DS-014",
        requestedBy: team.abena,
        requestedAt: at(2),
        status: "requested",
      },
    ])
    expect(await world.phaseState(team)).toBe("approved")
    expect(await world.statesOf(team)).toEqual(
      SCREENS.map((toolId) => [toolId, "locked"])
    )
    expect(await numbers()).toEqual([])

    const page = await view(team.esi)

    expect(page.state).toBe("approved")
    expect(page.changes).toMatchObject([
      {
        askedBy: "Abena Darkoa",
        reason: REASON,
        screens: [
          { toolId: DESIGN_BRIEF, name: "Design Brief" },
          { toolId: MASTER_SPEC, name: "Master Design Spec" },
        ],
        affectedIds: "DS-014",
        decided: undefined,
        result: undefined,
      },
    ])
    // Any student, whoever asked.
    expect(page.mayChange).toEqual({
      ask: false,
      withdraw: true,
      decide: false,
      putBack: false,
    })
  })

  it("needs a reason and a screen of the phase, each of a length that fits", async () => {
    const ask = (fields: Parameters<typeof world.ask>[2]) =>
      refused(world.ask(team, team.kwaku, fields))

    expect(await ask({ reason: "  " })).toContain(
      "Say what needs to change, and why."
    )
    expect(await ask({ reason: "x".repeat(2001) })).toContain(
      "Use at most 2000 characters."
    )
    expect(await ask({ screens: [] })).toContain("Pick at least one screen.")
    expect(await ask({ screens: [DESIGN_BRIEF, TRANSFORMATION] })).toBe(
      "Page not found"
    )
    expect(await ask({ affectedIds: "x".repeat(201) })).toContain(
      "Use at most 200 characters."
    )
    expect(await ask({ workbook: "03A" })).toBe("Page not found")
    expect(await world.requests(team)).toEqual([])
    expect(
      await ask({ reason: "x".repeat(2000), affectedIds: "y".repeat(200) })
    ).toBe(DONE)
  })

  it("is refused for a phase that is not approved", async () => {
    const NOT_APPROVED =
      "This phase is not approved, so it needs no change request."

    const ask = (workbook: string) =>
      refused(world.ask(team, team.kwaku, { workbook }))

    expect(await ask("02B")).toBe(NOT_APPROVED)
    expect(await ask("02C")).toBe(NOT_APPROVED)
    expect((await view(team.kwaku, "02B")).mayChange.ask).toBe(false)
    expect((await view(team.kwaku, "02C")).mayChange.ask).toBe(false)

    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    expect(await ask("02B")).toBe(NOT_APPROVED)
  })

  it("is once for a phase while a request on it is open, and each phase has its own", async () => {
    await putApproved("02B")
    await world.ask(team, team.kwaku, { now: at(2) })
    expect(await refused(world.ask(team, team.esi))).toBe(REQUESTED)
    expect(
      await refused(world.ask(team, team.esi, { workbook: "02B", now: at(3) }))
    ).toBe(DONE)

    await world.withdraw(team, team.kwaku, at(4))
    await world.ask(team, team.kwaku, { now: at(5) })
    await database
      .update(phaseChangeRequests)
      .set({ status: "withdrawn", decidedBy: team.esi, decidedAt: NOW })
      .where(eq(phaseChangeRequests.workbook, "02B"))
    await world.reopen(team, team.lecturer, at(6))
    expect(await refused(world.ask(team, team.esi))).toBe(REQUESTED)
  })

  it("the database refuses a second open request too", async () => {
    await world.ask(team, team.kwaku)

    await expect(
      database.pool.query(
        `INSERT INTO phase_change_requests (project_id, workbook, reason, screens, requested_by, requested_at)
         VALUES ($1, '02A', 'Again', '{02A-P1.1}', $2, now())`,
        [team.id, team.kwaku]
      )
    ).rejects.toThrow("phase_change_requests_open_unique")
  })

  it("at the same moment saves one, and the second is told", async () => {
    const answers = await Promise.all(
      [team.kwaku, team.esi].map((actor) => refused(world.ask(team, actor)))
    )

    expect(answers.toSorted()).toEqual([REQUESTED, DONE].toSorted())
    expect(await world.requests(team)).toHaveLength(1)
  })

  it("is refused for every phase once the last one is approved", async () => {
    const FINAL = "This project has its final approval, so it cannot change."

    await lastPhaseInReview()
    expect((await view()).mayChange.ask).toBe(true)
    await world.approve(team, team.lecturer, { workbook: "02G" })

    for (const workbook of ["02A", "02B", "02G"]) {
      expect(await refused(world.ask(team, team.kwaku, { workbook }))).toBe(
        FINAL
      )
      expect((await view(team.kwaku, workbook)).mayChange.ask).toBe(false)
    }
  })

  it("can be a part of a caller's own transaction, which may still undo it", async () => {
    const input = {
      projectId: team.id,
      workbook: "02A",
      reason: REASON,
      screens: [DESIGN_BRIEF],
      affectedIds: "",
    }

    await expect(
      database.transaction(async (transaction) => {
        const emails = await askForChangeIn({
          // Someone of another project. The caller answers for them.
          ctx: { transaction, actor: team.yaw },
          input,
        })

        expect(emails).toHaveLength(1)
        throw new Error("The caller stopped")
      })
    ).rejects.toThrow("The caller stopped")
    expect(await world.requests(team)).toEqual([])
    expect(await world.bellOf(team.lecturer)).toEqual([])
  })
})

describe("who may do what", () => {
  it("only students ask and withdraw, and everyone on the project reads", async () => {
    const NOT_ON_TEAM = "Only a student on the team can do this."
    const observer = await addPersonAs("Observer")
    const mentor = await addPersonAs("Mentor")
    const readers = [observer, mentor, team.lecturer]

    for (const actor of readers) {
      expect(await refused(world.ask(team, actor))).toBe(NOT_ON_TEAM)
      expect((await view(actor)).mayChange.ask).toBe(false)
    }

    await world.ask(team, team.kwaku)

    for (const actor of readers) {
      expect(await refused(world.withdraw(team, actor))).toBe(NOT_ON_TEAM)

      const { changes, mayChange } = await view(actor)

      expect(changes).toHaveLength(1)
      expect(mayChange).toEqual({
        ask: false,
        withdraw: false,
        decide: actor === team.lecturer,
        putBack: false,
      })
    }

    for (const actor of [team.ama, team.yaw]) {
      for (const change of [
        () => world.ask(team, actor),
        () => world.withdraw(team, actor),
        () => world.reopen(team, actor),
        () => world.reject(team, actor),
        () => world.view(team, actor),
      ]) {
        expect(await refused(change())).toBe("Page not found")
      }
    }

    expect(await world.requests(team)).toMatchObject([{ status: "requested" }])
  })

  const cannotDecide = async (actor: string) => {
    expect(await refused(world.reopen(team, actor))).toBe(UNCONFIRMED)
    expect(await refused(world.reject(team, actor))).toBe(UNCONFIRMED)
    expect((await view(actor)).mayChange.decide).toBe(false)
    expect(await world.phaseState(team)).toBe("approved")
    expect(await world.requests(team)).toMatchObject([{ status: "requested" }])
  }

  it("no student, observer or mentor decides", async () => {
    await world.ask(team, team.kwaku)

    for (const actor of [
      team.kwaku,
      team.esi,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]) {
      await cannotDecide(actor)
    }
  })

  it("no supervisor who is not confirmed decides", async () => {
    await world.ask(team, team.kwaku)
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    await cannotDecide(team.lecturer)
  })

  it("no supervisor who became a student since decides", async () => {
    await world.ask(team, team.kwaku)
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))
    await cannotDecide(team.lecturer)
  })

  it("nobody who is a student on the team decides, whatever else they hold", async () => {
    await world.ask(team, team.kwaku)
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.lecturer, role: "TE" })
    await cannotDecide(team.lecturer)
  })
})

describe("approving a request", () => {
  it("opens the whole phase with its answers, and nothing signed or ticked counts", async () => {
    const before = await world.records(team)

    await reopened()

    const after = await world.records(team)

    expect(after.map(({ state }) => state)).toEqual(
      Array.from({ length: 8 }, () => "draft")
    )
    expect(after.map(({ payload }) => payload)).toEqual(
      before.map(({ payload }) => payload)
    )

    const page = await view()

    expect(page).toMatchObject({
      state: "open_for_change",
      isReadyToSubmit: false,
      may: { fillIn: true },
      changes: [
        {
          decided: { as: "approved", by: "Dr. K. Mensah-Bonsu", at: at(3) },
          result: { kind: "open" },
        },
      ],
    })
    expect(page.releases.map(({ isChecked }) => isChecked)).toEqual(
      Array.from({ length: 4 }, () => false)
    )
    expect(page.signOffs.map(({ decision }) => decision)).toEqual([
      "Pending",
      "Pending",
      "Pending",
      "Pending",
    ])
    // The approved submission keeps the three signatures.
    expect(await world.signatures(team)).toHaveLength(3)
    expect(await world.requests(team)).toMatchObject([
      { status: "approved", replacesVersionId: (await versions())[0]!.id },
    ])
    expect((await world.detailsOf(team.id)).firstPhaseSubmittedAt).toEqual(NOW)
  })

  it("keeps every record as it was approved, with its submission", async () => {
    const before = await world.records(team)

    await reopened()
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      primaryObjective: "Deliver >=180 kg/hr.",
    })
    await changedAgain(4)

    const [kept] = await versions()

    const copies = await database
      .select()
      .from(phaseVersionRecords)
      .where(eq(phaseVersionRecords.versionId, kept!.id))
      .orderBy(phaseVersionRecords.toolId)

    expect(copies).toEqual(
      before.map((record) => ({
        versionId: kept!.id,
        toolId: record.toolId,
        recordId: record.id,
        payload: record.payload,
        submittedBy: team.kwaku,
        submittedAt: record.submittedAt,
        approvedBy: team.lecturer,
        approvedAt: record.approvedAt,
      }))
    )

    const [version] = await database.select().from(phaseVersions)

    expect(version).toMatchObject({
      number: 1,
      submissionId: (await world.submissions(team))[0]!.id,
      keptAt: at(3),
    })
  })

  it("is neither offered nor done for a phase that was approved without being submitted", async () => {
    const never =
      "This phase was approved without being submitted, so it cannot be changed."

    await putPhase("02B", "approved")

    expect((await view(team.kwaku, "02B")).mayChange.ask).toBe(false)
    expect(
      await refused(world.ask(team, team.kwaku, { workbook: "02B" }))
    ).toBe(never)

    // One that waits since before this was refused says why, and can be rejected.
    await database.insert(phaseChangeRequests).values({
      projectId: team.id,
      workbook: "02B",
      reason: REASON,
      screens: [TRANSFORMATION],
      requestedBy: team.kwaku,
      requestedAt: NOW,
    })
    expect(await refused(world.reopen(team, team.lecturer, at(3)))).toBe(never)
    expect(await world.phaseState(team, "02B")).toBe("approved")

    await world.reject(team, team.lecturer)
    expect((await world.requests(team)).at(-1)!.status).toBe("rejected")
  })

  it("changes nothing when one record is refused", async () => {
    await world.ask(team, team.kwaku)
    await database
      .update(toolRecords)
      .set({ state: "submitted" })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, CYCLE_PLAN)
        )
      )

    const before = await world.auditLines(team.id)

    expect(await refused(world.reopen(team, team.lecturer))).toBe(
      "A submitted record cannot be reopened"
    )
    expect(await world.phaseState(team)).toBe("approved")
    expect(await world.statesOf(team)).toEqual([
      ...SCREENS.slice(0, -1).map((toolId) => [toolId, "locked"]),
      [CYCLE_PLAN, "submitted"],
    ])
    expect(await numbers()).toEqual([])
    expect(await database.select().from(phaseVersionRecords)).toEqual([])
    expect((await view()).releases.every(({ isChecked }) => isChecked)).toBe(
      true
    )
    expect(await world.requests(team)).toMatchObject([{ status: "requested" }])
    expect(await world.auditLines(team.id)).toEqual(before)
    expect(await unread("phase_change_requested")).toBe(1)
  })

  it("uses a copy that is there already, and makes no second one", async () => {
    await reopened()
    await changedAgain(4)
    // Version 1 in force again, as the stage that restores one will have it.
    await database
      .update(projectPhases)
      .set({ version: 1 })
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02A")
        )
      )
    await world.ask(team, team.kwaku, { now: at(6) })
    await world.reopen(team, team.lecturer, at(7))

    const [first] = await versions()

    expect(await numbers()).toEqual([1])
    expect(
      (await world.requests(team)).map(
        ({ replacesVersionId }) => replacesVersionId
      )
    ).toEqual([first!.id, first!.id])
  })
})

describe("the version numbers", () => {
  it("go up with each approval after a change, and each one before is kept", async () => {
    const inForce = async () => (await view()).approvedVersion

    expect([await inForce(), await numbers()]).toEqual([1, []])

    await reopened()
    expect([await inForce(), await numbers()]).toEqual([1, [1]])

    await world.edit(team, team.kwaku, CYCLE_PLAN, (payload) =>
      withCell(payload, "cycles", 4, { endWeek: 15 })
    )
    await changedAgain(4)
    expect([await inForce(), await numbers()]).toEqual([2, [1]])
    expect((await view()).changes[0]!.result).toEqual({
      kind: "approved",
      version: 2,
      at: at(5),
    })

    await world.ask(team, team.esi, { now: at(6) })
    await world.reopen(team, team.lecturer, at(7))
    expect(await numbers()).toEqual([1, 2])
    await changedAgain(8)
    expect([await inForce(), await numbers()]).toEqual([3, [1, 2]])

    // The approved work is the changed one, and the first version is as it was.
    const lastWeeks = await database.pool.query(
      `SELECT v.number AS version, r.payload->'cycles'->4->>'endWeek' AS week
       FROM phase_version_records r JOIN phase_versions v ON v.id = r.version_id
       WHERE r.tool_id = $1
       UNION ALL
       SELECT NULL, payload->'cycles'->4->>'endWeek' FROM tool_records WHERE tool_id = $1
       ORDER BY version NULLS LAST`,
      [CYCLE_PLAN]
    )

    // The one with no number is the record as it is now.
    expect(lastWeeks.rows).toEqual([
      { version: 1, week: "16" },
      { version: 2, week: "15" },
      { version: null, week: "15" },
    ])

    const [states] = await phaseStatesOf(database, [team.id])

    expect(states).toMatchObject({ state: "approved", version: 3 })
  })

  it("a sent-back round adds none", async () => {
    await reopened()
    await world.submitAgain(team, at(4))
    await world.sendBack(team, team.lecturer, "Not yet", at(5))
    await changedAgain(6)
    expect((await view()).approvedVersion).toBe(2)
  })
})

describe("working on the change", () => {
  it("shows Open for a change with the reason, then Sent back with the comment", async () => {
    const stateOf = async () => (await phaseStatesOf(database, [team.id]))[0]!

    // Sent back before the first approval: that is over.
    await reopened()
    expect(await stateOf()).toMatchObject({
      state: "open_for_change",
      changeReason: REASON,
    })

    const [record] = await world.records(team)

    expect(
      await sentBackReason(database, { id: record!.id, state: "draft" })
    ).toBeNull()

    await world.submitAgain(team, at(4))
    expect(await stateOf()).toMatchObject({
      state: "in_review",
      changeReason: undefined,
    })

    await world.sendBack(team, team.lecturer, "Check the shaft.", at(5))
    expect(await stateOf()).toMatchObject({
      state: "sent_back",
      changeReason: undefined,
    })
    expect((await view()).state).toBe("sent_back")
    expect(
      await sentBackReason(database, { id: record!.id, state: "draft" })
    ).toBe("Check the shaft.")

    await changedAgain(6)
    await world.ask(team, team.kwaku, { now: at(8), reason: "Again" })
    await world.reopen(team, team.lecturer, at(9))
    // The submission that was sent back was for the change before.
    expect(await stateOf()).toMatchObject({
      state: "open_for_change",
      changeReason: "Again",
    })
  })

  it("does not take a sent-back submission from before the change for one of it", async () => {
    await reopened()
    // The last submission is one sent back, as when an older version was put back.
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02A",
      submittedBy: team.kwaku,
      submittedAt: at(2),
      decision: "sent_back",
      comment: "Old",
      decidedBy: team.lecturer,
      decidedAt: at(2),
      checkResults: [],
      limitValues: {},
    })

    expect((await view()).state).toBe("open_for_change")
  })

  it("runs the checks on the answers as they are now", async () => {
    await reopened()
    await world.editUnit(team, team.kwaku, "")

    const { checks, screens } = await view()

    expect(checks.find(({ id }) => id === "G-1.3")).toMatchObject({
      found: "1",
      problem: "Incomplete: DS-001.",
    })
    expect(screens.find(({ toolId }) => toolId === MASTER_SPEC)!.wrong).toBe(1)
    expect(await refused(world.submitAgain(team, at(4)))).toBe(
      "This phase cannot be signed yet."
    )
  })

  it("keeps every ID, gives none twice, and still offers the requirements", async () => {
    const idsOf = async (toolId: string, table: string) =>
      z
        .array(z.object({ id: z.string() }))
        .parse(
          (await world.records(team)).find((each) => each.toolId === toolId)!
            .payload[table]
        )
        .map(({ id }) => id)

    const before = await idsOf(LIFE_PHASE_REQS, "requirements")

    await reopened()
    expect(await idsOf(LIFE_PHASE_REQS, "requirements")).toEqual(before)

    const offered = await liveColumnOptionsOf(database, team.id, MASTER_SPEC)

    expect(offered.get("specifications")!.get("sources")).toHaveLength(32)

    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
      requirements: [
        ...z
          .array(z.record(z.string(), z.json()))
          .parse(payload.requirements)
          .slice(0, -1),
        { statement: "Another" },
      ],
    }))
    expect(await idsOf(LIFE_PHASE_REQS, "requirements")).toEqual([
      ...before.slice(0, -1),
      "LP-013",
    ])
  })

  it("after the second approval nothing opens, and nobody hears that something did", async () => {
    await putPhase("02B", "approved")
    await putPhase("02C", "open")
    await reopened()
    await world.quiet()
    await changedAgain(4)

    expect(await world.phaseState(team, "02B")).toBe("approved")
    expect(await world.phaseState(team, "02C")).toBe("open")
    expect(await world.phaseState(team, "02D")).toBeUndefined()

    const told = {
      kind: "phase_approved_again",
      title: "P1 is approved again",
      text: "Peeler",
      path: phasePath(team.id, "02A"),
    }

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([told])
    }

    expect(world.sent().at(-1)).toEqual([
      "student.lead@university.example",
      "P1 of Peeler is approved again",
    ])
    expect(await world.requests(team)).toMatchObject([
      { status: "applied", appliedVersion: 2, appliedAt: at(5) },
    ])
  })
})

describe("a later phase while the first is open for a change", () => {
  it("can be filled in and started, not submitted, and its page says why", async () => {
    await reopened()

    // A new screen, too.
    await secondPhaseReady()

    const page = await view(team.kwaku, "02B")

    expect(page).toMatchObject({
      state: "open",
      isComplete: true,
      isReadyToSubmit: false,
      held: [HELD],
    })

    const submit = () => refused(world.submit(team, team.kwaku, at(20), "02B"))

    expect(await submit()).toBe(HELD)
    await world.submitAgain(team, at(5))
    expect(await submit()).toBe(HELD)
    await world.approve(team, team.lecturer, { now: at(6) })
    expect((await view(team.kwaku, "02B")).held).toEqual([])
    expect(await submit()).toBe(DONE)
  })

  it("in review is not approved, but can be sent back", async () => {
    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.ask(team, team.kwaku, { now: at(3) })
    expect((await view(team.lecturer, "02B")).held).toEqual([])
    await world.reopen(team, team.lecturer, at(4))

    const approve = () =>
      refused(world.approve(team, team.lecturer, { workbook: "02B" }))

    expect(await approve()).toBe(HELD)
    await world.submitAgain(team, at(5))
    expect(await approve()).toBe(HELD)
    expect((await view(team.lecturer, "02B")).held).toEqual([HELD])
    expect(await world.phaseState(team, "02B")).toBe("in_review")

    await world.sendBack(team, team.lecturer, "Wait", at(6), "02B")
    expect(await world.phaseState(team, "02B")).toBe("open")

    await world.approve(team, team.lecturer, { now: at(7) })
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(8), "02B")
    expect(await approve()).toBe(DONE)
  })

  it("is submitted and approved as usual while a request only waits", async () => {
    await world.ask(team, team.kwaku)
    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.approve(team, team.lecturer, { workbook: "02B" })
    expect(await world.phaseState(team, "02B")).toBe("approved")
  })

  it("the last phase waits for every request, also one that only waits", async () => {
    await lastPhaseInReview()
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(2) })

    const approve = () =>
      refused(world.approve(team, team.lecturer, { workbook: "02G" }))

    expect(await approve()).toBe("Decide the change request for P2 first.")
    expect((await view(team.lecturer, "02G")).held).toEqual([
      "Decide the change request for P2 first.",
    ])
    await world.withdraw(team, team.kwaku)
    await world.ask(team, team.kwaku, { now: at(3) })
    await world.reopen(team, team.lecturer, at(4))
    expect(await approve()).toBe(HELD)
    await changedAgain(5)
    expect(await approve()).toBe(DONE)
  })
})

describe("rejecting and withdrawing", () => {
  it("a rejection needs a reason of at most 500 characters, and leaves the phase approved", async () => {
    await world.ask(team, team.kwaku)

    const reject = (reason: string) =>
      refused(world.reject(team, team.lecturer, reason, at(3)))

    expect(await reject("  ")).toContain("Say why, so the team knows.")
    expect(await reject("x".repeat(501))).toContain(
      "Use at most 500 characters."
    )
    expect(await world.requests(team)).toMatchObject([{ status: "requested" }])
    expect(await reject("The order is placed.")).toBe(DONE)
    expect(await world.phaseState(team)).toBe("approved")

    const { changes, mayChange } = await view()

    expect(changes).toMatchObject([
      {
        decided: {
          as: "rejected",
          by: "Dr. K. Mensah-Bonsu",
          at: at(3),
          reason: "The order is placed.",
        },
        result: undefined,
      },
    ])
    // Another may be asked for.
    expect(mayChange.ask).toBe(true)
  })

  it("a second decision or withdrawal is told what happened", async () => {
    const all = async () => [
      await refused(world.reopen(team, team.lecturer)),
      await refused(world.reject(team, team.lecturer)),
      await refused(world.withdraw(team, team.kwaku)),
    ]

    await world.ask(team, team.kwaku, { now: at(2) })
    await world.withdraw(team, team.esi, at(3))
    expect(await all()).toEqual([WITHDRAWN, WITHDRAWN, WITHDRAWN])
    expect((await view()).changes[0]).toMatchObject({
      decided: { as: "withdrawn", by: "Esi Mansah" },
      result: undefined,
    })

    await world.ask(team, team.kwaku, { now: at(4) })
    await world.reject(team, team.lecturer)
    expect(await all()).toEqual([DECIDED, DECIDED, DECIDED])

    await world.ask(team, team.kwaku, { now: at(5) })
    await world.reopen(team, team.lecturer, at(6))
    expect(await all()).toEqual([DECIDED, DECIDED, DECIDED])
    await changedAgain(7)
    expect(await all()).toEqual([DECIDED, DECIDED, DECIDED])
  })
})

describe("two people at once", () => {
  it.each([
    ["two approvals", ["reopen", "reopen"], [DECIDED]],
    ["an approval and a rejection", ["reopen", "reject"], [DECIDED]],
    [
      "a decision and a withdrawal",
      ["reopen", "withdraw"],
      [DECIDED, WITHDRAWN],
    ],
  ] as const)("%s: the first counts", async (_what, steps, messages) => {
    await world.ask(team, team.kwaku)

    const answers = await Promise.all(
      steps.map((step) =>
        refused(
          world[step](team, step === "withdraw" ? team.kwaku : team.lecturer)
        )
      )
    )

    expect(answers.filter((answer) => answer === DONE)).toHaveLength(1)
    expect(messages).toContain(answers.find((answer) => answer !== DONE))
    expect((await numbers()).length).toBeLessThanOrEqual(1)

    const [request] = await world.requests(team)

    expect(await world.phaseState(team)).toBe(
      request!.status === "approved" ? "open" : "approved"
    )
  })

  it("reopening the first phase and approving the second never cross", async () => {
    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.ask(team, team.kwaku, { now: at(3) })

    const requestId = await world.requestId(team)

    expect(requestId).toBeDefined()
    expect(
      await world.inOrder(team, [
        () => world.reopen(team, team.lecturer, at(4)),
        () => world.approve(team, team.lecturer, { workbook: "02B" }),
      ])
    ).toEqual([DONE, HELD])
    expect(await world.phaseState(team)).toBe("open")
    expect(await world.phaseState(team, "02B")).toBe("in_review")
  })

  it("sent together with no order, the second phase is never approved over an open one", async () => {
    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.ask(team, team.kwaku, { now: at(3) })

    const [reopening, approving] = await Promise.all([
      refused(world.reopen(team, team.lecturer, at(4))),
      refused(world.approve(team, team.lecturer, { workbook: "02B" })),
    ])

    expect(reopening).toBe(DONE)

    const moves = (await world.auditLines(team.id)).filter(
      ({ field, newValue }) =>
        (field === "phase.02A" && newValue === "open") ||
        (field === "phase.02B" && newValue === "approved")
    )

    // Approved first, while the first phase still was, or not at all.
    if (approving === DONE) {
      expect(moves.map(({ field }) => field)).toContain("phase.02B")
    } else {
      expect(approving).toBe(HELD)
      expect(await world.phaseState(team, "02B")).toBe("in_review")
    }
  })

  it("reopening the first phase and approving the last never leaves both done", async () => {
    await lastPhaseInReview()
    await world.ask(team, team.kwaku)

    const [reopening, approving] = await Promise.all([
      refused(world.reopen(team, team.lecturer)),
      refused(world.approve(team, team.lecturer, { workbook: "02G" })),
    ])

    expect(reopening).toBe(DONE)
    expect([HELD, "Decide the change request for P1 first."]).toContain(
      approving
    )
    expect(await world.phaseState(team, "02G")).toBe("in_review")
  })
})

describe("who is told", () => {
  const path = () => phasePath(team.id, "02A")

  it("of a request: the supervisor, in the bell and by email, until it is decided", async () => {
    const TITLE = "Esi Mansah asks to change P1 of Peeler"

    for (const end of ["reopen", "reject", "withdraw"] as const) {
      team = await world.setUp()
      await world.submitted(team)
      await world.approve(team, team.lecturer)
      await world.quiet()
      await world.ask(team, team.esi)

      expect(await world.bellOf(team.lecturer)).toEqual([
        {
          kind: "phase_change_requested",
          title: TITLE,
          text: REASON,
          path: path(),
        },
      ])
      expect(world.sent()).toEqual([
        ["supervisor.cl3@university.example", TITLE],
      ])

      for (const student of [team.kwaku, team.esi, team.abena]) {
        expect(await world.bellOf(student)).toEqual([])
      }

      expect(await unread("phase_change_requested")).toBe(1)
      await world[end](team, end === "withdraw" ? team.kwaku : team.lecturer)
      expect(await unread("phase_change_requested")).toBe(0)
    }
  })

  it.each([
    [
      "reopen",
      {
        kind: "phase_change_approved",
        title: "P1 is open for a change",
        text: "Peeler",
      },
      "P1 of Peeler is open for a change",
    ],
    [
      "reject",
      {
        kind: "phase_change_rejected",
        title: "The change to P1 of Peeler was rejected",
        text: "The order is placed.",
      },
      "The change to P1 of Peeler was rejected",
    ],
  ] as const)(
    "of a decision (%s): every student in the bell, and the leader by email",
    async (step, told, subject) => {
      await world.ask(team, team.abena)
      await world.quiet()
      await world[step](team, team.lecturer)

      for (const student of [team.kwaku, team.esi, team.abena]) {
        expect(await world.bellOf(student)).toEqual([{ ...told, path: path() }])
      }

      expect(await world.bellOf(team.lecturer)).toEqual([])
      expect(world.sent()).toEqual([
        ["student.lead@university.example", subject],
      ])
    }
  )

  it("of a withdrawal: nobody", async () => {
    await world.ask(team, team.abena)
    await world.quiet()
    await world.withdraw(team, team.kwaku)

    for (const person of [team.kwaku, team.esi, team.abena, team.lecturer]) {
      expect(await world.bellOf(person)).toEqual([])
    }

    expect(world.sent()).toEqual([])
  })

  it("the change is saved though its email cannot be sent", async () => {
    world.transport().send = async () => {
      throw new Error("No connection")
    }

    await world.ask(team, team.kwaku)
    expect(await world.requests(team)).toHaveLength(1)
    expect(await world.bellOf(team.lecturer)).toHaveLength(1)
  })
})

describe("the audit log", () => {
  it("has a line for asking, deciding, completing and withdrawing, about the project", async () => {
    await world.ask(team, team.kwaku, { now: at(2) })

    const first = await world.requestId(team)

    await world.withdraw(team, team.kwaku, at(3))
    await world.ask(team, team.kwaku, { now: at(4) })

    const second = await world.requestId(team)

    await world.reject(team, team.lecturer)
    await world.ask(team, team.kwaku, { now: at(5) })

    const third = await world.requestId(team)

    await world.reopen(team, team.lecturer, at(6))
    await changedAgain(7)

    const asked = (id: string) => [
      "change_requested",
      null,
      { id, status: "requested", reason: REASON },
    ]

    expect(await changeLines()).toEqual([
      asked(first),
      [
        "updated",
        { id: first, status: "requested" },
        { id: first, status: "withdrawn" },
      ],
      asked(second),
      [
        "change_rejected",
        { id: second, status: "requested" },
        { id: second, status: "rejected", reason: "The order is placed." },
      ],
      asked(third),
      [
        "change_approved",
        { id: third, status: "requested" },
        { id: third, status: "approved" },
      ],
      [
        "change_applied",
        { id: third, status: "approved" },
        { id: third, status: "applied" },
      ],
    ])

    const lines = await world.auditLines(team.id)

    // The phase, and each row of the release list that went back to No.
    expect(
      lines.filter(
        ({ field, newValue }) => field === "phase.02A" && newValue === "open"
      )
    ).toHaveLength(2)
    expect(
      lines.filter(
        ({ field, newValue }) =>
          field.startsWith("release.02A.") && newValue === false
      )
    ).toHaveLength(4)
  })
})

describe("closing the project", () => {
  const close = () =>
    closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
      now: at(9),
    })

  it("withdraws a request that waits, with its bell line read and a line in the log", async () => {
    await world.ask(team, team.esi)

    const id = await world.requestId(team)

    await close()
    expect((await view()).changes).toMatchObject([
      {
        decided: { as: "withdrawn", by: "Kwaku Boateng", at: at(9) },
        result: { kind: "project_closed" },
      },
    ])
    expect(await unread("phase_change_requested")).toBe(0)
    expect((await changeLines()).at(-1)).toEqual([
      "updated",
      { id, status: "requested" },
      { id, status: "withdrawn" },
    ])
    expect((await view()).mayChange).toEqual({
      ask: false,
      withdraw: false,
      decide: false,
      putBack: false,
    })

    for (const change of [
      () => world.ask(team, team.kwaku),
      () => world.withdraw(team, team.kwaku),
      () => world.reopen(team, team.lecturer),
      () => world.reject(team, team.lecturer),
    ]) {
      expect(await refused(change())).toBe("This project is closed.")
    }
  })

  it("leaves a phase that is open for a change as it is, to read", async () => {
    await reopened()
    await close()
    expect(await view()).toMatchObject({
      state: "open_for_change",
      may: { fillIn: false },
      changes: [{ result: { kind: "open" } }],
    })
    expect(await world.requests(team)).toMatchObject([{ status: "approved" }])
  })
})

describe("the supervisor's queue", () => {
  const list = () => listReviews({ ctx: ctx(team.lecturer), now: at(10) })

  const count = async () =>
    (await countReviews({ ctx: ctx(team.lecturer) })).waiting

  it("lists the requests that wait, the oldest first, and counts them with the phases", async () => {
    await secondPhaseReady()
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.ask(team, team.esi, { now: new Date("2026-12-08T10:00:00Z") })

    const { waiting, changes } = await list()

    expect(waiting).toHaveLength(1)
    expect(changes).toMatchObject([
      {
        project: { name: "Peeler" },
        phase: { gate: "AG-1" },
        reason: REASON,
        askedBy: "Esi Mansah",
        waited: "2 working days",
      },
    ])
    expect(await count()).toBe(2)

    await world.approve(team, team.lecturer, { workbook: "02B" })
    await world.ask(team, team.kwaku, {
      workbook: "02B",
      now: new Date("2026-12-07T10:00:00Z"),
    })
    expect((await list()).changes.map(({ phase }) => phase.number)).toEqual([
      2, 1,
    ])
  })

  it("moves a decided one to Decided, among the phases, and none that was withdrawn", async () => {
    await world.ask(team, team.kwaku, { now: at(2) })
    await world.withdraw(team, team.kwaku, at(3))
    await world.ask(team, team.kwaku, { now: at(4) })
    await world.reject(team, team.lecturer, "No", at(5))
    await world.ask(team, team.kwaku, { now: at(6) })
    await world.reopen(team, team.lecturer, at(7))

    const { changes, decided } = await list()

    expect(changes).toEqual([])
    expect(decided.map(({ decision }) => decision)).toEqual([
      "change_approved",
      "change_rejected",
      "approved",
    ])
    expect(await count()).toBe(0)
  })

  it("has none of a project that is closed, or of a supervisor who is not confirmed", async () => {
    await world.ask(team, team.kwaku)
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    expect((await list()).changes).toEqual([])
    expect(await count()).toBe(0)

    await database
      .update(supervisorRequests)
      .set({ status: "confirmed", reason: null })
      .where(eq(supervisorRequests.projectId, team.id))
    expect(await count()).toBe(1)
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })
    expect((await list()).changes).toEqual([])
    expect(await count()).toBe(0)
  })
})

it("a project's tile says Open for a change", async () => {
  await reopened()
  // The second phase opened last. Without it, the first is the newest.
  await database
    .delete(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, team.id),
        eq(projectPhases.workbook, "02B")
      )
    )

  const [project] = await listMyProjects({ ctx: ctx(team.kwaku), input: {} })

  expect(project!.phase).toEqual({ number: 1, state: "open_for_change" })
  expect(
    await database
      .select({ at: projectDetails.firstPhaseSubmittedAt })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, team.id))
  ).toEqual([{ at: NOW }])
})
