import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"

import {
  chapterReviews,
  personProfiles,
  personProjectRoles,
  projectPhases,
  supervisorRequests,
  type Role,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { passingParityAnswers } from "@/lib/parity-index"
import type { FeedbackFields } from "@/lib/thesis-feedback"
import type { SupervisorReview } from "@/lib/thesis-review"
import { BELIEVE_AND_PUGH, PARITY_INDEX, PORTFOLIO_LOCK } from "@/lib/tool-id"
import type { Team } from "@/server/phases/testing"
import { at, createMarkWorld } from "@/server/phases/testing-marks"
import {
  passingLockAnswers,
  tickReleases,
} from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"

import {
  answerFeedback,
  askFeedbackAgain,
  closeFeedback,
  logFeedback,
} from "./feedback"
import { approvedWorkForLastPhase } from "./last-phase-approved"
import { readChapterReview, readThesisReview } from "./read-review"
import {
  approveChapter,
  askForRevisions,
  handOverChapter,
} from "./review-chapter"

export const PUGH = `${BELIEVE_AND_PUGH}:pugh`

export const REVISE = "Show the torsion derivation step by step."

const NOBODY = "00000000-0000-4000-8000-000000000009"

export const chapterId = (id: string) => `02G-${id}`

// Projects of product design whose last phase is open, after the first two went through
// the app. Every function is about the project that `begin` made.
export function createThesisWorld() {
  const world = createMarkWorld()
  const { database, ctx } = world

  let team: Team

  const putPhase = (workbook: Workbook, state: PhaseState) =>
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

  const open = world.once(async () => {
    team = await world.begin()
    await world.secondPhase("approved")

    for (const workbook of ["02C", "02D", "02E", "02F"] as const) {
      await putPhase(workbook, "approved")
    }

    await putPhase("02G", "open")
    // Whom the last phase also asks to sign.
    await database
      .insert(personProjectRoles)
      .values({ personId: team.abena, projectId: team.id, role: "CA" })
    await world.quiet()

    return team
  })

  async function begin(): Promise<Team> {
    team = await open()

    return team
  }

  // One chapter, complete unless it is about approved work and picks none.
  const write = (id: string, text = "It works.", values: JsonObject = {}) => {
    const { approved, ...more } = values

    return world.save(chapterId(id), {
      sections: [{ heading: "Results", text, ...(approved && { approved }) }],
      ...more,
    })
  }

  const lockAnswers = () =>
    passingLockAnswers(database, { projectId: team.id, by: team.kwaku })

  // P7.1 and P7.3 with all their checks passed, on the approved work as it is now, and
  // Yes to the release list.
  const settleIndex = async () => {
    await world.save(
      PARITY_INDEX,
      passingParityAnswers(
        await approvedWorkForLastPhase(database, { id: team.id })
      )
    )
    await world.save(PORTFOLIO_LOCK, await lockAnswers())
    await tickReleases(database, {
      projectId: team.id,
      workbook: "02G",
      by: team.kwaku,
      at: NOW,
    })
  }

  // The matrix that a chapter picks, with another word in its first row.
  async function changeMatrix() {
    await world.edit(team, team.kwaku, BELIEVE_AND_PUGH, (payload) => {
      // SAFETY: the grid of the sample, as the save took it.
      const grid = payload.pugh as { own: Record<string, JsonObject> }
      const [first] = Object.keys(grid.own)

      return {
        ...payload,
        pugh: {
          ...grid,
          own: {
            ...grid.own,
            [first!]: {
              ...grid.own[first!],
              rationale: "Two drums cost less to clean",
            },
          },
        },
      }
    })
  }

  // P2 opened for a change, edited and approved again, in four minutes.
  async function changeP2(
    now: number,
    edit: () => Promise<void> = changeMatrix
  ) {
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(now) })
    await world.reopen(team, team.lecturer, at(now + 1))
    await edit()
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(now + 2), "02B")
    await world.approve(team, team.lecturer, {
      workbook: "02B",
      now: at(now + 3),
    })
  }

  const page = (actor = team.kwaku, now = at(60)) =>
    readThesisReview({ ctx: ctx(actor), input: { projectId: team.id }, now })

  const box = async (id: string, actor = team.lecturer) =>
    (await readChapterReview({
      ctx: ctx(actor),
      input: { projectId: team.id, toolId: chapterId(id) },
    }))!

  // What a page shows of one chapter: its status, its review and the phases that changed.
  async function stands(id: string) {
    const { status, review, comment, changedIn } = await box(id)

    return [
      status,
      review,
      ...(comment ? [comment] : []),
      ...changedIn.map(({ number }) => `P${number}`),
    ]
  }

  const handOver = (id: string, actor = team.kwaku, now = at(30)) =>
    handOverChapter({
      ctx: ctx(actor),
      input: { projectId: team.id, toolId: chapterId(id) },
      now,
    })

  type Deciding = {
    actor?: string
    hash?: string
    seen?: SupervisorReview
    now?: Date
  }

  // As the page the supervisor has open would send it.
  async function seenOf(id: string, { hash, seen }: Deciding) {
    const shown = await box(id)

    return {
      projectId: team.id,
      toolId: chapterId(id),
      hash: hash ?? shown.hash ?? "",
      seen: seen ?? shown.review ?? ("waiting" as const),
    }
  }

  const approveOne = async (id: string, deciding: Deciding = {}) =>
    approveChapter({
      ctx: ctx(deciding.actor ?? team.lecturer),
      input: await seenOf(id, deciding),
      now: deciding.now ?? at(31),
    })

  const revise = async (
    id: string,
    { reason = REVISE, ...deciding }: Deciding & { reason?: string } = {}
  ) =>
    askForRevisions({
      ctx: ctx(deciding.actor ?? team.lecturer),
      input: { ...(await seenOf(id, deciding)), reason },
      now: deciding.now ?? at(31),
    })

  // Handed over and approved.
  async function pass(id: string) {
    await handOver(id)
    await approveOne(id)
  }

  const handOvers = () =>
    database
      .select()
      .from(chapterReviews)
      .where(eq(chapterReviews.projectId, team.id))
      .orderBy(chapterReviews.toolId, chapterReviews.number)

  const log = ({
    actor = team.lecturer,
    now = at(40),
    ...fields
  }: Partial<FeedbackFields> & { actor?: string; now?: Date } = {}) =>
    logFeedback({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        comment: "Verify the cost.",
        saidBy: "panel",
        chapters: [chapterId("CH-07")],
        owners: ["TE", "CA"],
        targetDate: "",
        ...fields,
      },
      now,
    })

  const point = async (code = "FB-01") =>
    (await page()).feedback.find((each) => each.code === code)

  const ofPoint = async (code?: string) => ({
    projectId: team.id,
    feedbackId: (await point(code))?.id ?? NOBODY,
  })

  const answer = async ({
    actor = team.kwaku,
    reason = "Added the table.",
    code = "FB-01",
    now = at(41),
  } = {}) =>
    answerFeedback({
      ctx: ctx(actor),
      input: { ...(await ofPoint(code)), reason },
      now,
    })

  const askAgain = async ({
    actor = team.lecturer,
    reason = "Which table?",
    code = "FB-01",
    now = at(42),
    answeredAt,
  }: {
    actor?: string
    reason?: string
    code?: string
    now?: Date
    answeredAt?: Date
  } = {}) =>
    askFeedbackAgain({
      ctx: ctx(actor),
      input: {
        ...(await ofPoint(code)),
        reason,
        answeredAt: answeredAt ?? (await point(code))?.answer?.at ?? at(0),
      },
      now,
    })

  const close = async ({
    actor = team.lecturer,
    code = "FB-01",
    now = at(43),
  } = {}) => closeFeedback({ ctx: ctx(actor), input: await ofPoint(code), now })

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

  // The ways in which the supervisor may no longer decide.
  const noLonger = {
    "is not confirmed": () =>
      database
        .update(supervisorRequests)
        .set({ status: "refused", reason: "Not a lecturer" })
        .where(eq(supervisorRequests.projectId, team.id)),
    "became a student": () =>
      database
        .update(personProfiles)
        .set({ persona: "student" })
        .where(eq(personProfiles.personId, team.lecturer)),
    "is a student on the team too": () =>
      database.insert(personProjectRoles).values({
        personId: team.lecturer,
        projectId: team.id,
        role: "TE",
      }),
  }

  return {
    ...world,
    putPhase,
    begin,
    changeMatrix,
    changeP2,
    write,
    lockAnswers,
    settleIndex,
    page,
    box,
    stands,
    handOver,
    approveOne,
    revise,
    pass,
    handOvers,
    log,
    point,
    answerPoint: answer,
    askPointAgain: askAgain,
    closePoint: close,
    addPersonAs,
    noLonger,
  }
}
