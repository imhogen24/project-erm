import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import { FileNotFoundError, fileLinkFor } from "@imhogen/engine/files/files"
import { sendRecordFile } from "@imhogen/engine/files/send-record-file"
import type { Storages } from "@imhogen/engine/files/storage"
import { getDocumentControl } from "@imhogen/engine/document-control"
import { unsafePutBackGroupIn } from "@imhogen/engine/records/record-group"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  files,
  notifications,
  personProfiles,
  personProjectRoles,
  phaseSignatures,
  phaseVersionRecords,
  phaseVersions,
  projectPhases,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import { phasePath } from "@/lib/project-paths"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_BOM,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { partWithDocument } from "@/samples/parts"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { olderCopiesOf } from "./kept-versions"
import { phaseStatesOf } from "./phase-states"
import { countReviews, listReviews } from "./read-reviews"
import { readKeptScreen, readVersion } from "./read-version"
import {
  createReviewWorld,
  MASTER_BOM_SAMPLE,
  partsWithQuantity,
  planUntil,
  refused,
  BRIEF,
  type Team,
} from "./testing"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const DONE = "it was not refused"

const NONE_OPEN = "There is no open change to this phase."

const NOT_FOUND = "Page not found"

const REASON = "The bearings do not fit the budget."

const BRIEF_NEW: JsonObject = {
  ...BRIEF,
  primaryObjective: "Deliver >=180 kg/hr.",
}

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

const WEEKS = "Academic phase & sprint schedule"

const checkOf = async (id: string) =>
  (await view()).checks.find((check) => check.id === id)!

const rowsIn = (payload: JsonObject) =>
  z.array(z.record(z.string(), z.json())).parse(payload.requirements)

const idsNow = async () =>
  rowsIn(
    (await world.records(team)).find(
      ({ toolId }) => toolId === LIFE_PHASE_REQS
    )!.payload
  ).map(({ id }) => id)

// One more requirement, filled in so that the phase may pass.
const addRequirement = (statement: string) =>
  world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
    requirements: [
      ...rowsIn(payload),
      {
        lifePhase: "4. Assembly",
        statement,
        priority: "W",
        rationale: "The mill",
        status: "Verified",
      },
    ],
  }))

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

const view = (actor = team.kwaku, workbook = "02A") =>
  world.view(team, actor, workbook)

const listed = async () => (await view()).earlier.map(({ number }) => number)

const keptNumbers = async () =>
  (
    await database
      .select({ number: phaseVersions.number })
      .from(phaseVersions)
      .where(eq(phaseVersions.projectId, team.id))
      .orderBy(phaseVersions.number)
  ).map(({ number }) => number)

async function reopen(minutes: number, reason = "The mill needs 180 kg/hr.") {
  await world.ask(team, team.kwaku, { now: at(minutes), reason })
  await world.reopen(team, team.lecturer, at(minutes + 1))
}

async function approveAgain(minutes: number) {
  await world.submitAgain(team, at(minutes))
  await world.approve(team, team.lecturer, { now: at(minutes + 1) })
}

const putBack = (now = at(20), reason = REASON) =>
  world.putBack(team, team.lecturer, { reason, now })

const version = (number: string | number, actor = team.kwaku) =>
  readVersion({
    ctx: ctx(actor),
    input: { projectId: team.id, workbook: "02A", version: String(number) },
  })

const keptScreen = (
  number: string | number,
  toolId: string = DESIGN_BRIEF,
  actor = team.kwaku
) =>
  readKeptScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version: String(number) },
  })

// The screens that changed, with their fields.
const changedSince = async () => {
  const { replaced } = await view()

  return (
    replaced && [
      replaced.version,
      Object.fromEntries(
        [...replaced.changed].filter(([, labels]) => labels.length > 0)
      ),
    ]
  )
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

// Everything a put-back may change, to see that a refused one changed nothing.
const everything = async () => ({
  records: await world.records(team),
  requests: await world.requests(team),
  submissions: await world.submissions(team),
  signatures: await world.signatures(team),
  audit: await world.auditLines(team.id),
  bell: await world.bellOf(team.kwaku),
  releases: (await view()).releases,
  phase: await world.phaseState(team),
})

describe("reading an earlier version", () => {
  it("shows its checks and sign-off, with the phase going on", async () => {
    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await addRequirement("Fold for the pickup.")
    await approveAgain(4)

    expect((await view()).earlier).toEqual([
      {
        number: 1,
        approvedAt: at(1),
        approvedBy: "Dr. K. Mensah-Bonsu",
        isThesisOnly: false,
        replacedAt: at(3),
      },
    ])

    const first = await version(1)

    expect(first).toMatchObject({
      number: 1,
      approvedAt: at(1),
      screens: [
        { toolId: DESIGN_BRIEF, name: "Design Brief" },
        { toolId: LIFE_PHASE_ANALYSIS, name: "Life Phase Analysis" },
        { toolId: LIFE_PHASE_REQS, name: "Life Phase Reqs" },
        { toolId: SYSTEM_REQS, name: "System Reqs" },
        { toolId: ENV_REG_REQS, name: "Env & Reg Reqs" },
        { toolId: MASTER_SPEC, name: "Master Design Spec" },
        { toolId: PLAN_AND_STRATEGY, name: "Plan & Strategy" },
        { toolId: CYCLE_PLAN, name: "Cycle Execution Plan" },
      ],
    })
    expect(first.checks.at(-1)).toMatchObject({
      id: "G-1.6",
      found: "32 of 32",
    })
    expect((await checkOf("G-1.6")).found).toBe("33 of 33")
    expect(
      first.signOffs.map(({ names, decision, date, signAs }) => [
        names,
        decision,
        date,
        signAs,
      ])
    ).toEqual([
      [["Kwaku Boateng"], "Approved", NOW, undefined],
      [["Esi Mansah"], "Approved", NOW, undefined],
      [["Abena Darkoa"], "Approved", NOW, undefined],
      [["Dr. K. Mensah-Bonsu"], "Approved", at(1), undefined],
    ])
  })

  it("shows a screen as it was, with the document control of then", async () => {
    const [before] = await world.records(team)
    const control = await getDocumentControl(database, team.kwaku, before!.id)

    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await world.submitAgain(team, at(4))
    await world.sendBack(team, team.lecturer, "Not yet", at(5))

    // Another student submits it.
    for (const { id } of (await view()).releases) {
      await world.tick(team, team.esi, id)
    }

    await world.signAll(team)
    await world.submit(team, team.esi, at(6))
    await world.approve(team, team.lecturer, { now: at(7) })

    const kept = await keptScreen(1)

    expect(kept.shown).toEqual(before!.payload)
    expect(kept.approvedAt).toEqual(at(1))
    expect(kept.control).toEqual({
      ...control,
      completedAt: before!.approvedAt,
      durationSeconds: expect.any(Number),
    })
    expect(kept.control.preparedBy!.name).toBe("Kwaku Boateng")
    expect(
      (await getDocumentControl(database, team.kwaku, before!.id)).preparedBy!
        .name
    ).toBe("Esi Mansah")
  })

  it("is for everyone on the project, also once it is closed, and nobody else", async () => {
    await reopen(2)

    const observer = await addPersonAs("Observer")
    const mentor = await addPersonAs("Mentor")

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    for (const actor of [team.abena, team.lecturer, observer, mentor]) {
      expect((await version(1, actor)).number).toBe(1)
      expect((await keptScreen(1, MASTER_SPEC, actor)).number).toBe(1)
      expect((await view(actor)).earlier).toHaveLength(1)
    }

    // IMHOGEN's staff, and a student of another team.
    for (const actor of [team.ama, team.yaw]) {
      expect(await refused(version(1, actor))).toBe(NOT_FOUND)
      expect(await refused(keptScreen(1, DESIGN_BRIEF, actor))).toBe(NOT_FOUND)
    }
  })

  it("is not found for any number the phase does not list", async () => {
    await reopen(2)
    await approveAgain(4)

    for (const number of ["2", "9", "0", "01", "x", ""]) {
      expect(await refused(version(number))).toBe(NOT_FOUND)
      expect(await refused(keptScreen(number))).toBe(NOT_FOUND)
    }

    // A screen of another phase, and none.
    expect(await refused(keptScreen(1, TRANSFORMATION))).toBe(NOT_FOUND)
    expect(await refused(keptScreen(1, "S9"))).toBe(NOT_FOUND)
    expect(
      await refused(
        readVersion({
          ctx: ctx(team.kwaku),
          input: { projectId: team.id, workbook: "03A", version: "1" },
        })
      )
    ).toBe(NOT_FOUND)
  })
})

describe("what changed since the version, on the phase page", () => {
  it("names the fields while it is open and in review, and nothing else", async () => {
    expect(await changedSince()).toBeUndefined()
    await reopen(2)
    expect(await changedSince()).toEqual([1, {}])

    // Saved again with the same values.
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)
    await world.save(team, team.kwaku, CYCLE_PLAN, planUntil(16))
    expect(await changedSince()).toEqual([1, {}])

    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await world.save(team, team.kwaku, CYCLE_PLAN, planUntil(15))

    const both = [
      1,
      { [DESIGN_BRIEF]: ["Primary Objective"], [CYCLE_PLAN]: [WEEKS] },
    ]

    expect(await changedSince()).toEqual(both)
    await world.submitAgain(team, at(4))
    expect(await changedSince()).toEqual(both)
    await world.approve(team, team.lecturer, { now: at(5) })
    expect(await changedSince()).toBeUndefined()

    // Compared with the version the request replaced, not the first.
    await reopen(6)
    expect(await changedSince()).toEqual([2, {}])
  })
})

describe("a change that cannot pass", () => {
  it.each([
    ["kg/hr", "0", undefined],
    ["kg/h", "0", undefined],
    ["", "1", "Incomplete: DS-001."],
  ])("with %j as the unit of DS-001", async (unit, found, problem) => {
    await reopen(2)
    await world.editUnit(team, team.kwaku, unit)
    expect((await checkOf("G-1.3")).found).toBe(found)
    expect((await checkOf("G-1.3")).problem).toBe(problem)

    const submitted = await refused(world.submitAgain(team, at(4)))

    expect(submitted).toBe(problem ? "This phase cannot be signed yet." : DONE)
  })

  it("no longer holds a later phase once the version is put back, and nothing new opens", async () => {
    await world.fillConcepts(team)
    await world.signAll(team, "02B")
    await reopen(2)
    await world.editUnit(team, team.kwaku, "")

    const submit = () => refused(world.submit(team, team.kwaku, at(9), "02B"))

    expect(await submit()).toBe(
      "P1 is open for a change. It must be approved again first."
    )
    await world.quiet()
    await putBack()
    expect(await world.phaseState(team, "02C")).toBeUndefined()

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect((await world.bellOf(student)).map(({ kind }) => kind)).toEqual([
        "phase_put_back",
      ])
    }

    expect(await submit()).toBe(DONE)
    await world.approve(team, team.lecturer, { workbook: "02B" })
    expect(await world.phaseState(team, "02B")).toBe("approved")
  })
})

describe("the version numbers", () => {
  it("follow the table: a put-back adds none, and version 2 is kept once", async () => {
    const now = async () => [
      (await view()).approvedVersion,
      await keptNumbers(),
      await listed(),
    ]

    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await approveAgain(4)
    expect(await now()).toEqual([2, [1], [1]])

    await reopen(6)
    expect(await now()).toEqual([2, [1, 2], [2, 1]])
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)
    expect(await putBack(at(8))).toBeUndefined()
    expect(await now()).toEqual([2, [1, 2], [1]])
    // The version in force is on the phase's own page.
    expect(await refused(version(2))).toBe(NOT_FOUND)

    await reopen(9)
    expect(await now()).toEqual([2, [1, 2], [2, 1]])
    expect((await view()).earlier[0]!.replacedAt).toEqual(at(10))
    await world.save(team, team.kwaku, CYCLE_PLAN, planUntil(15))
    await approveAgain(11)
    expect(await now()).toEqual([3, [1, 2], [2, 1]])

    // It opens with the answers it had, and its own approval.
    expect((await version(2)).approvedAt).toEqual(at(5))
    expect((await keptScreen(2)).shown.primaryObjective).toBe(
      "Deliver >=180 kg/hr."
    )
    expect((await world.records(team)).at(-1)!.payload).toEqual(planUntil(15))
  })
})

describe("putting the approved version back", () => {
  it("gives every record its answers and approval, and the phase its signatures, checks and release list", async () => {
    const before = await world.records(team)
    const page = await view()

    const control = () =>
      getDocumentControl(database, team.kwaku, before[0]!.id)

    const controlBefore = await control()

    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await world.save(team, team.kwaku, CYCLE_PLAN, planUntil(15))
    // Signed for the change.
    await world.tick(team, team.kwaku, "REL-01")
    await world.tick(team, team.kwaku, "REL-02")
    await world.tick(team, team.kwaku, "REL-03")
    await world.tick(team, team.kwaku, "REL-04")
    await world.sign(team, team.esi, "DE")
    await putBack()

    const after = await world.records(team)

    expect(after).toEqual(
      before.map((record) => ({
        ...record,
        lockedAt: record.approvedAt,
        updatedAt: expect.any(Date),
      }))
    )

    for (const [index, { updatedAt }] of after.entries()) {
      expect(updatedAt.getTime()).toBeGreaterThan(
        before[index]!.updatedAt.getTime()
      )
    }

    const now = await view()

    expect(now.state).toBe("approved")
    expect(now.checks).toEqual(page.checks)
    expect(now.signOffs).toEqual(page.signOffs)
    expect(now.releases).toEqual(page.releases)
    expect(now.releases.every(({ isChecked }) => isChecked)).toBe(true)
    expect(now.mayChange.ask).toBe(true)
    expect(now.replaced).toBeUndefined()

    const [phase] = await database
      .select()
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02A")
        )
      )

    expect(phase).toMatchObject({
      state: "approved",
      approvedAt: at(1),
      version: 1,
    })
    // Nothing signed for the change is left to count for the next one.
    expect(
      await database
        .select()
        .from(phaseSignatures)
        .where(isNull(phaseSignatures.submissionId))
    ).toEqual([])
    expect(await control()).toMatchObject({
      preparedBy: controlBefore.preparedBy,
      checkedBy: controlBefore.checkedBy,
      checkedAt: controlBefore.checkedAt,
      approvedAt: controlBefore.approvedAt,
      iteration: 1,
    })
  })

  it("puts back the version the request replaced, never an older one", async () => {
    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await approveAgain(4)
    await reopen(6)
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      primaryObjective: "X",
    })
    await putBack()

    expect((await world.records(team))[0]!.payload).toEqual(
      expect.objectContaining({ primaryObjective: "Deliver >=180 kg/hr." })
    )
    // The signatures and the review are those of version 2.
    expect((await view()).signOffs.at(-1)!.date).toEqual(at(5))
  })

  it("voids a record started since", async () => {
    await reopen(2)

    const [kept] = await database.select().from(phaseVersions)

    // A version from before the phase had its last screen. The database keeps versions as they
    // are, so the rule is lifted to make one.
    await database.pool.query(
      "ALTER TABLE phase_version_records DISABLE TRIGGER USER"
    )
    await database
      .delete(phaseVersionRecords)
      .where(
        and(
          eq(phaseVersionRecords.versionId, kept!.id),
          eq(phaseVersionRecords.toolId, CYCLE_PLAN)
        )
      )
    await database.pool.query(
      "ALTER TABLE phase_version_records ENABLE TRIGGER USER"
    )
    expect((await changedSince())![1]).toEqual({ [CYCLE_PLAN]: [WEEKS] })
    await putBack()
    expect(await world.statesOf(team)).toEqual([
      ...SCREENS.slice(0, -1).map((toolId) => [toolId, "locked"]),
      [CYCLE_PLAN, "void"],
    ])
  })

  it("while the new submission is in review ends it with no decision", async () => {
    const queue = () => listReviews({ ctx: ctx(team.lecturer), now: at(30) })

    const count = async () =>
      (await countReviews({ ctx: ctx(team.lecturer) })).waiting

    const unread = async () =>
      (
        await database
          .select()
          .from(notifications)
          .where(
            and(
              eq(notifications.kind, "phase_submitted"),
              isNull(notifications.readAt)
            )
          )
      ).length

    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await world.submitAgain(team, at(4))
    expect([
      (await queue()).waiting.length,
      await count(),
      await unread(),
    ]).toEqual([1, 1, 1])
    expect((await view(team.lecturer)).mayChange.putBack).toBe(true)

    await putBack()
    expect([
      (await queue()).waiting.length,
      await count(),
      await unread(),
    ]).toEqual([0, 0, 0])
    expect((await queue()).decided.map(({ decision }) => decision)).toEqual([
      "change_approved",
      "approved",
    ])
    expect(await world.statesOf(team)).toEqual(
      SCREENS.map((toolId) => [toolId, "locked"])
    )

    const page = await view()

    expect(page.waitingId).toBeUndefined()
    expect(page.reviews).toMatchObject([
      {
        decision: "put_back",
        putBackVersion: 1,
        decidedAt: at(20),
        decidedBy: "Dr. K. Mensah-Bonsu",
        comment: undefined,
      },
      { decision: "approved" },
    ])
    // The signatures of the approval, not of the submission that ended.
    expect(page.signOffs[0]!.date).toEqual(NOW)
    expect(page.signOffs.at(-1)!.date).toEqual(at(1))
  })

  it("ends the request, with who, when and why", async () => {
    await reopen(2)
    await putBack()
    expect((await view()).changes).toMatchObject([
      {
        decided: { as: "approved", at: at(3) },
        result: {
          kind: "put_back",
          version: 1,
          at: at(20),
          by: "Dr. K. Mensah-Bonsu",
          reason: REASON,
        },
      },
    ])
    expect(await refused(world.ask(team, team.kwaku))).toBe(DONE)
  })

  it("a submission sent back during the ended change no longer counts", async () => {
    await reopen(2)
    await world.submitAgain(team, at(4))
    await world.sendBack(team, team.lecturer, "Check the shaft.", at(5))
    // Sent back is still open for the change.
    expect((await view(team.lecturer)).mayChange.putBack).toBe(true)
    await putBack(at(6))
    await reopen(7, "Another motor.")

    expect((await phaseStatesOf(database, [team.id]))[0]).toMatchObject({
      state: "open_for_change",
      changeReason: "Another motor.",
    })
    expect((await view()).state).toBe("open_for_change")

    for (const { id } of await world.records(team)) {
      expect(await sentBackReason(database, { id, state: "draft" })).toBeNull()
    }
  })

  it("changes nothing when one record is refused", async () => {
    await reopen(2)
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
    await database
      .update(toolRecords)
      .set({ state: "approved" })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, CYCLE_PLAN)
        )
      )

    const before = await everything()

    expect(await refused(putBack())).toBe(
      "A approved record cannot be put back"
    )
    expect(await everything()).toEqual(before)
  })

  it("the engine's step refuses a copy of a record that is not there", async () => {
    await reopen(2)

    const [record] = await world.records(team)
    const before = await world.records(team)
    const [copy] = await database.select().from(phaseVersionRecords)

    expect(
      await refused(
        database.transaction((transaction) =>
          unsafePutBackGroupIn({
            ctx: { transaction, actor: team.lecturer },
            input: {
              projectId: team.id,
              recordIds: [record!.id],
              copies: [
                {
                  ...copy!,
                  recordId: "00000000-0000-4000-8000-000000000009",
                },
              ],
              reason: REASON,
            },
          })
        )
      )
    ).toBe("A copy is of a record that is not there")
    expect(await world.records(team)).toEqual(before)
  })
})

describe("the IDs of the requirements", () => {
  it("given during a change that was put back are never given again", async () => {
    const before = await idsNow()

    await reopen(2)
    await addRequirement("Fold for the pickup.")
    expect(await idsNow()).toEqual([...before, "LP-013"])
    expect(await changedSince()).toEqual([
      1,
      { [LIFE_PHASE_REQS]: ["Requirements"] },
    ])
    await putBack()
    expect(await idsNow()).toEqual(before)

    // No line about the count itself, only about the answers.
    const fields = (await world.auditLines(team.id)).map(({ field }) => field)

    expect(fields).toContain("payload.requirements")
    expect(fields).not.toContain("payload.lastRequirement")

    await reopen(21)
    // The count is higher than in the version, and that is no change.
    expect(await changedSince()).toEqual([1, {}])
    await addRequirement("Lift with two people.")
    expect(await idsNow()).toEqual([...before, "LP-014"])
  })

  it("a row taken away and typed again is a change, as its ID is another", async () => {
    await reopen(2)
    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
      requirements: rowsIn(payload).map((row, index, { length }) =>
        index === length - 1
          ? Object.fromEntries(
              Object.entries(row).filter(([key]) => key !== "id")
            )
          : row
      ),
    }))
    expect(await changedSince()).toEqual([
      1,
      { [LIFE_PHASE_REQS]: ["Requirements"] },
    ])
  })

  it("open in an earlier version with the words they had then", async () => {
    await reopen(2)
    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) => ({
      requirements: rowsIn(payload)
        .toSpliced(2, 1)
        .with(0, { ...rowsIn(payload)[0], statement: "Peel at 180 kg/hr." }),
    }))

    const { tool, shown } = await keptScreen(1, MASTER_SPEC)
    const [specifications] = tool.fields

    const sources =
      specifications?.type === "table"
        ? specifications.columns.find(({ key }) => key === "sources")
        : undefined

    expect(sources).toMatchObject({
      options: expect.arrayContaining([
        "LP-001: System shall peel and grate fresh cassava tubers at >=150 kg/hr continuous throughput.",
        expect.stringMatching(/^LP-003: /),
      ]),
    })
    // Nothing it picked reads as removed.
    expect(tableProblems(tool.fields, shown)).toEqual([])
    // The count is not part of the screen.
    expect(tool.fields.some(({ hidden }) => hidden)).toBe(false)
  })
})

// The parts list approved, and open for a change since.
async function partsReopened(values: JsonObject) {
  await world.submitParts(team, values)
  await world.approve(team, team.lecturer, { workbook: "02E", now: at(4) })
  await world.ask(team, team.kwaku, {
    workbook: "02E",
    screens: [MASTER_BOM],
    now: at(5),
  })
  await world.reopen(team, team.lecturer, at(6))
}

it("a limit the approved work no longer fits does not stop a put-back", async () => {
  await partsReopened(MASTER_BOM_SAMPLE)
  await world.save(team, team.kwaku, MASTER_BOM, {
    ...MASTER_BOM_SAMPLE,
    ...partsWithQuantity("Pillow Block", 3),
  })
  await world.setLimit(team, "budget_cap", "4050")
  await putBack()

  const { state, checks } = await view(team.kwaku, "02E")

  expect(state).toBe("approved")
  // As it was approved.
  expect(checks.find(({ id }) => id === "G-5.2")).toMatchObject({
    found: "GHS 4,125",
    note: "75 below the cap",
  })
})

describe("who may put it back", () => {
  const ONLY = "Only the supervisor can put a version back."

  const UNCONFIRMED = "You are not confirmed as the supervisor yet."

  beforeEach(() => reopen(2))

  const cannot = async (actor: string, message: string) => {
    expect(await refused(world.putBack(team, actor))).toBe(message)

    if (message !== NOT_FOUND) {
      expect((await view(actor)).mayChange.putBack).toBe(false)
    }

    expect(await world.phaseState(team)).toBe("open")
    expect(await world.requests(team)).toMatchObject([{ status: "approved" }])
  }

  it("no student, observer or mentor", async () => {
    for (const actor of [
      team.kwaku,
      team.esi,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]) {
      await cannot(actor, ONLY)
    }
  })

  it("nobody who is not on the project", async () => {
    await cannot(team.ama, NOT_FOUND)
    await cannot(team.yaw, NOT_FOUND)
  })

  it("no supervisor who is not confirmed", async () => {
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))
    await cannot(team.lecturer, UNCONFIRMED)
  })

  it("no supervisor who became a student", async () => {
    await database
      .update(personProfiles)
      .set({ persona: "student" })
      .where(eq(personProfiles.personId, team.lecturer))
    await cannot(team.lecturer, UNCONFIRMED)
  })

  it("nobody who is a student on the team, whatever else they hold", async () => {
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.lecturer, role: "TE" })
    await cannot(team.lecturer, ONLY)
  })

  it("only with a reason of at most 500 characters", async () => {
    expect((await view(team.lecturer)).mayChange.putBack).toBe(true)
    expect(await refused(putBack(at(20), "  "))).toContain(
      "Say why, so the team knows."
    )
    expect(await refused(putBack(at(20), "x".repeat(501)))).toContain(
      "Use at most 500 characters."
    )
    expect(await world.phaseState(team)).toBe("open")
    expect(await refused(putBack(at(20), "x".repeat(500)))).toBe(DONE)
  })

  it("not on a closed project", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })
    await cannot(team.lecturer, "This project is closed.")
  })
})

describe("when no change is open", () => {
  it("is refused while a request only waits, and once it ended in any way", async () => {
    const tell = () => refused(putBack())

    await world.ask(team, team.kwaku, { now: at(2) })
    expect(await tell()).toBe(NONE_OPEN)
    expect((await view(team.lecturer)).mayChange.putBack).toBe(false)
    await world.reject(team, team.lecturer)
    expect(await tell()).toBe(NONE_OPEN)

    await reopen(4)
    await approveAgain(6)
    expect(await tell()).toBe(NONE_OPEN)

    await reopen(8)
    expect(await tell()).toBe(DONE)
    expect(await tell()).toBe(NONE_OPEN)
  })
})

describe("two at once: the first counts", () => {
  const saveBrief = () => world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)

  beforeEach(async () => {
    await reopen(2)
    await world.save(team, team.kwaku, CYCLE_PLAN, planUntil(15))
  })

  it("a put-back and an approval, either first", async () => {
    await world.submitAgain(team, at(4))

    const approve = () => world.approve(team, team.lecturer, { now: at(5) })

    expect(await world.inOrder(team, [() => putBack(), approve])).toEqual([
      DONE,
      "This phase was already decided.",
    ])
    expect((await view()).approvedVersion).toBe(1)

    await reopen(30)
    await world.submitAgain(team, at(32))
    expect(await world.inOrder(team, [approve, () => putBack()])).toEqual([
      DONE,
      NONE_OPEN,
    ])
    expect((await view()).approvedVersion).toBe(2)
  })

  it("with no order, one of the two is saved whole", async () => {
    await world.submitAgain(team, at(4))

    const answers = await Promise.all([
      refused(putBack()),
      refused(world.approve(team, team.lecturer, { now: at(5) })),
    ])

    expect(answers.filter((answer) => answer === DONE)).toHaveLength(1)

    const [request] = await world.requests(team)
    const wasPutBack = answers[0] === DONE

    expect(request!.status).toBe(wasPutBack ? "put_back" : "applied")
    expect((await view()).approvedVersion).toBe(wasPutBack ? 1 : 2)
    expect((await world.records(team)).at(-1)!.payload).toEqual(
      planUntil(wasPutBack ? 16 : 15)
    )
  })

  it("a put-back and a submission", async () => {
    for (const { id } of (await view()).releases) {
      await world.tick(team, team.kwaku, id)
    }

    await world.signAll(team)
    expect(
      await world.inOrder(team, [
        () => putBack(),
        () => world.submit(team, team.kwaku, at(5)),
      ])
    ).toEqual([DONE, "This phase was already submitted."])
    expect(await world.phaseState(team)).toBe("approved")
    expect(await world.submissions(team)).toHaveLength(1)
  })

  it("two put-backs, and a save that comes after", async () => {
    const answers = await Promise.all([refused(putBack()), refused(putBack())])

    expect(answers.toSorted()).toEqual([NONE_OPEN, DONE].toSorted())
    expect(await refused(saveBrief())).toBe("This phase is not open.")
    expect((await world.records(team))[0]!.payload).toEqual(
      expect.objectContaining({ primaryObjective: BRIEF.primaryObjective })
    )
  })
})

describe("who is told", () => {
  it("every student in the bell, with the reason, and the leader by email", async () => {
    await reopen(2)
    await world.quiet()
    await putBack()

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "phase_put_back",
          title: "P1 is back to version 1",
          text: REASON,
          path: phasePath(team.id, "02A"),
        },
      ])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([
      ["student.lead@university.example", "P1 of Peeler is back to version 1"],
    ])
  })

  it("the version is back though the email cannot be sent", async () => {
    await reopen(2)
    world.transport().send = async () => {
      throw new Error("No connection")
    }

    await putBack()
    expect(await world.phaseState(team)).toBe("approved")
    expect((await world.bellOf(team.esi)).at(-1)!.kind).toBe("phase_put_back")
  })
})

it("the audit log holds the put-back with its reason, and what the team typed", async () => {
  await reopen(2)
  await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF_NEW)
  await world.sign(team, team.esi, "DE").catch(() => undefined)

  const id = await world.openRequestId(team)

  await putBack()

  const lines = await world.auditLines(team.id)

  expect(lines).toContainEqual({
    action: "updated",
    field: "change_request",
    oldValue: { id, status: "approved" },
    newValue: { id, status: "put_back", reason: REASON },
    reason: REASON,
  })
  expect(lines).toContainEqual({
    action: "transitioned",
    field: "phase.02A",
    oldValue: "open",
    newValue: "approved",
    reason: REASON,
  })
  expect(
    lines.filter(
      ({ field, oldValue, newValue }) =>
        field === "state" && oldValue === "draft" && newValue === "locked"
    )
  ).toHaveLength(8)
  expect(
    lines
      .filter(({ field }) => field === "payload.primaryObjective")
      .map(({ oldValue, newValue }) => [oldValue, newValue])
  ).toContainEqual([BRIEF_NEW.primaryObjective, BRIEF.primaryObjective])
  expect(
    lines.filter(
      ({ field, newValue }) =>
        field.startsWith("release.02A.") && newValue === true
    )
  ).toHaveLength(8)
})

describe("a file only an earlier version holds", () => {
  const LINK = "https://files.example/visit.pdf"

  const withQuote = (file: string): JsonObject =>
    partWithDocument(MASTER_BOM_SAMPLE, file)

  const storage: Storages = {
    uploadthing: {
      signedLink: async (key: string) => `https://storage.example/${key}`,
      read: async () => Buffer.from(""),
      write: async () => "",
      remove: async () => undefined,
    },
  }

  // The approved phase holds the file on Quote or Data Sheet, and the change after it
  // took the file away.
  async function removed(file: string) {
    await partsReopened(withQuote(file))
    await world.save(
      team,
      team.kwaku,
      MASTER_BOM,
      partWithDocument(MASTER_BOM_SAMPLE, "")
    )

    return (await world.records(team)).find(
      ({ toolId }) => toolId === MASTER_BOM
    )!.id
  }

  it("still opens for whoever may read the record, and is not found for anyone else", async () => {
    const [file] = await database
      .insert(files)
      .values({
        key: "visit-key",
        name: "visit.pdf",
        contentType: "application/pdf",
        storage: "uploadthing",
        size: 2048,
        uploadedBy: team.kwaku,
        projectId: team.id,
      })
      .returning()

    const reference = fileReference(file!.id)
    const recordId = await removed(reference)

    const open = (actor: string, older = true, ref = reference) =>
      fileLinkFor(
        database,
        actor,
        recordId,
        ref,
        storage,
        older ? olderCopiesOf : undefined
      )

    for (const actor of [team.esi, await addPersonAs("Observer")]) {
      expect(await open(actor)).toBe("https://storage.example/visit-key")
    }

    // One same refusal: without older copies, as in the ERM, for someone who is
    // not on the project, and for a file no copy ever held.
    for (const attempt of [
      () => open(team.esi, false),
      () => open(team.yaw),
      () => open(team.ama),
      () => open(team.esi, true, "https://files.example/other.pdf"),
    ]) {
      await expect(attempt()).rejects.toThrow(FileNotFoundError)
    }
  })

  it("through the answer of the app's own address too", async () => {
    const recordId = await removed(LINK)

    const get = (actor: string) =>
      sendRecordFile({
        ctx: ctx(actor),
        input: {
          request: new Request(
            `http://localhost/api/files/${recordId}?ref=${encodeURIComponent(LINK)}`
          ),
          recordId,
        },
        olderCopies: olderCopiesOf,
      })

    expect((await get(team.abena)).headers.get("location")).toBe(LINK)
    await expect(get(team.yaw)).rejects.toThrow("404")
  })
})
