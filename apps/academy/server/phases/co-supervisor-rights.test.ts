import {
  addComment,
  listComments,
  resolveComment,
} from "@imhogen/engine/comments/comments"
import { mentionable } from "@imhogen/engine/comments/mentionable"
import {
  currentRecordId,
  getRecordScreen,
} from "@imhogen/engine/records/screen"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { meetingMinutes, projectPhases } from "@/db/schema"
import { DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { readClosingFee } from "@/server/closing-fee/read-closing-fee"
import { readInbox } from "@/server/inbox/read-inbox"
import { changeReviewMinutesSetting } from "@/server/limits/review-minutes-setting"
import { approveMinutes } from "@/server/minutes/approve-minutes"
import { finalizeMinutes } from "@/server/minutes/finalize-minutes"
import { setSignOff } from "@/server/minutes/set-status"
import { createMinutesWorld } from "@/server/minutes/testing"
import { nameLeader } from "@/server/projects/change-people"
import {
  agreeCalendar,
  sendBackCalendar,
} from "@/server/projects/change-calendar"
import { NOW } from "@/server/projects/testing"
import { askToStop } from "@/server/supervisors/ask-for-replacement"
import { approvePlan, askForPlanChanges } from "@/server/test-plan/review-plan"
import {
  askFeedbackAgain,
  closeFeedback,
  logFeedback,
} from "@/server/thesis/feedback"
import { approveChapter, askForRevisions } from "@/server/thesis/review-chapter"

import { approvePhase, openThesisOnly, sendBackPhase } from "./decide-phase"
import { approveChange, rejectChange } from "./decide-change"
import { agreeMark, askMarkAgain } from "./decide-mark"
import { putVersionBack } from "./put-back"
import { countReviews } from "./read-reviews"
import { BRIEF, refused, type Team } from "./testing"

vi.setConfig({ testTimeout: 30_000 })

const world = createMinutesWorld()

const { database, ctx } = world

const NOT_CONFIRMED = "You are not confirmed as the supervisor yet."

const SOME = "00000000-0000-4000-8000-000000000009"

let team: Team

let co: string

beforeEach(async () => {
  team = await world.setUp()
  co = await world.joinAs(team, "Dr. Yaw Boadu", "CoSupervisor")
})

afterAll(async () => {
  await database.pool.end()
})

describe("what only the lead supervisor does", () => {
  const reason = "Because."

  // Each as its button calls it.
  const decisions = [
    [
      "approve a phase",
      () =>
        approvePhase({
          ctx: ctx(co),
          input: { projectId: team.id, workbook: "02A", submissionId: SOME },
        }),
    ],
    [
      "send a phase back",
      () =>
        sendBackPhase({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            workbook: "02A",
            submissionId: SOME,
            reason,
          },
        }),
    ],
    [
      "open the thesis only",
      () =>
        openThesisOnly({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            workbook: "02A",
            submissionId: SOME,
            usedUp: [],
            reason,
          },
        }),
    ],
    [
      "approve a change",
      () =>
        approveChange({
          ctx: ctx(co),
          input: { projectId: team.id, requestId: SOME },
        }),
    ],
    [
      "reject a change",
      () =>
        rejectChange({
          ctx: ctx(co),
          input: { projectId: team.id, requestId: SOME, reason },
        }),
    ],
    [
      "agree a mark",
      () =>
        agreeMark({
          ctx: ctx(co),
          input: { projectId: team.id, markId: SOME, answeredAt: NOW },
        }),
    ],
    [
      "ask a mark again",
      () =>
        askMarkAgain({
          ctx: ctx(co),
          input: { projectId: team.id, markId: SOME, answeredAt: NOW, reason },
        }),
    ],
    [
      "approve a test plan",
      () =>
        approvePlan({ ctx: ctx(co), input: { projectId: team.id, hash: "x" } }),
    ],
    [
      "ask for changes to a test plan",
      () =>
        askForPlanChanges({
          ctx: ctx(co),
          input: { projectId: team.id, hash: "x", reason },
        }),
    ],
    [
      "approve a chapter",
      () =>
        approveChapter({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            toolId: "02G-CH01",
            hash: "x",
            seen: "waiting",
          },
        }),
    ],
    [
      "ask for revisions of a chapter",
      () =>
        askForRevisions({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            toolId: "02G-CH01",
            hash: "x",
            seen: "waiting",
            reason,
          },
        }),
    ],
    [
      "close a point of feedback",
      () =>
        closeFeedback({
          ctx: ctx(co),
          input: { projectId: team.id, feedbackId: SOME },
        }),
    ],
    [
      "ask about feedback again",
      () =>
        askFeedbackAgain({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            feedbackId: SOME,
            answeredAt: NOW,
            reason,
          },
        }),
    ],
    [
      "change a limit",
      () => world.setLimit({ ...team, lecturer: co }, "budget_cap", "4200"),
    ],
  ] as const

  it.each(decisions)("is refused to: %s", async (_name, decide) => {
    expect(await refused(decide())).toBe(NOT_CONFIRMED)
  })

  it("is refused in its own words where a step has them", async () => {
    expect(
      await refused(
        putVersionBack({
          ctx: ctx(co),
          input: { projectId: team.id, requestId: SOME, reason },
        })
      )
    ).toBe("Only the supervisor can put a version back.")
    expect(
      await refused(
        nameLeader({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            leaderId: team.esi,
            leaves: "no",
            roles: ["DE"],
          },
        })
      )
    ).toBe("Only the confirmed supervisor can name a new leader.")

    for (const other of [
      () =>
        changeReviewMinutesSetting({
          ctx: ctx(co),
          input: { projectId: team.id, required: true, reason },
        }),
      () =>
        askToStop({
          ctx: ctx(co),
          input: { projectId: team.id, details: "Too busy." },
        }),
      () =>
        logFeedback({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            comment: "Why?",
            saidBy: "panel",
            chapters: [],
            owners: [],
            targetDate: "2027-01-01",
          },
        }),
    ]) {
      await expect(other()).rejects.toMatchObject({ name: "EngineError" })
    }
  })

  it("is refused for a calendar that waits", async () => {
    await world.propose(team.id, team.kwaku)

    const seen = (await world.seenOf(team.id))!

    for (const decide of [agreeCalendar, sendBackCalendar]) {
      await expect(
        decide({
          ctx: ctx(co),
          input: { projectId: team.id, seen, reason },
          now: NOW,
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    }
  })

  it("is refused also when the phase waits, and the page offers no button and no queue", async () => {
    await world.submitted(team)
    expect(await refused(world.approve(team, co))).toBe(NOT_CONFIRMED)
    expect(await refused(world.sendBack(team, co))).toBe(NOT_CONFIRMED)

    const { may, mayChange, mayMark } = await world.view(team, co)

    expect(may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: false,
      approve: false,
      openThesisOnly: undefined,
    })
    expect(Object.values({ ...mayChange, ...mayMark })).not.toContain(true)
    expect(await countReviews({ ctx: ctx(co) })).toEqual({
      supervises: false,
      waiting: 0,
    })
    expect(await readInbox({ ctx: ctx(co) })).toEqual([])
  })
})

describe("what only the team does", () => {
  it("is refused: typing, signing and submitting", async () => {
    await world.complete(team)
    expect(await refused(world.save(team, co, DESIGN_BRIEF, BRIEF))).not.toBe(
      "it was not refused"
    )
    expect(await refused(world.sign(team, co, "PL"))).not.toBe(
      "it was not refused"
    )
    expect(await refused(world.submit(team, co))).toBe(
      "Only a student on the team can do this."
    )
    expect(
      (await getRecordScreen(database, co, team.id, DESIGN_BRIEF)).record
    ).toBeTruthy()
  })
})

describe("what a co-supervisor helps with", () => {
  it("is comments: to write, answer, resolve and be mentioned, also once the plan ended", async () => {
    await world.complete(team)
    await world.setWorkspace(team.workspace, {
      plan: "capstone_pro",
      planEndsOn: "2026-01-01",
    })

    const recordId = (await currentRecordId(database, team.id, MASTER_SPEC))!

    await addComment({
      ctx: ctx(co),
      input: {
        recordId,
        body: "Which unit?",
        row: { field: "specifications", key: "DS-004" },
      },
    })

    const [thread] = (await listComments({
      ctx: ctx(co),
      input: { recordId },
    }))!

    expect(thread).toMatchObject({
      authorName: "Dr. Yaw Boadu",
      authorRole: "CoSupervisor",
      row: { name: "DS-004" },
    })
    await resolveComment({ ctx: ctx(co), input: { commentId: thread!.id } })
    expect(
      (
        await mentionable(database, { projectId: team.id, toolId: MASTER_SPEC })
      ).map(({ name }) => name)
    ).toContain("Dr. Yaw Boadu")
  })

  it("is minutes: to write a draft and take the notes, but not to finalize or approve", async () => {
    const id = await world.startMinutes(team, co, { title: "With us" })

    await world.write(team, co, id, { noteTaker: co, recordingAgreed: true })

    const { values, savedAt, canWrite } = await world.readOne(team, co, id)

    expect(canWrite).toBe(true)
    expect(values.noteTaker).toBe(co)

    // Also as the one who took the notes.
    expect(
      await refused(
        finalizeMinutes({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            minutesId: id,
            expectedSavedAt: new Date(savedAt),
          },
        })
      )
    ).toBe(
      "Only the project lead, the note taker or the supervisor can finalize minutes."
    )
    await database.update(meetingMinutes).set({
      state: "finalized",
      finalizedBy: team.kwaku,
      finalizedAt: NOW,
    })
    expect(
      await refused(
        approveMinutes({
          ctx: ctx(co),
          input: { projectId: team.id, minutesId: id },
        })
      )
    ).toBe("Only the supervisor can approve minutes.")
    expect(
      await refused(
        setSignOff({
          ctx: ctx(co),
          input: {
            projectId: team.id,
            minutesId: id,
            rowId: "Q-01",
            value: "Approved",
            seen: "Pending",
          },
        })
      )
    ).toBe("Only the supervisor can set this.")
  })

  it("reads the closing fee as an observer does", async () => {
    await database
      .update(projectPhases)
      .set({ workbook: "02G" })
      .where(eq(projectPhases.projectId, team.id))

    const observer = await world.joinAs(team, "Ama Observer", "Observer")

    const read = (actor: string) =>
      readClosingFee({
        ctx: ctx(actor),
        input: { projectId: team.id },
      })

    const seen = await read(co)

    expect(seen).toEqual(await read(observer))
    expect(seen).toMatchObject({ mayStart: false, mayPay: false })
    expect(seen.payments).toBeUndefined()
  })
})
