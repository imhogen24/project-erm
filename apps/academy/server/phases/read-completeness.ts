import type { Transaction } from "@imhogen/engine/audit"
import { listComments } from "@imhogen/engine/comments/comments"
import type { ActionContext } from "@imhogen/engine/context"
import { commentPath } from "@imhogen/engine/notifications/raise"
import { wordsOfErrors } from "@imhogen/engine/records/error-words"
import {
  looseEndKinds,
  looseEnds,
  type LooseEndKind,
} from "@imhogen/engine/records/loose-ends"
import { and, eq } from "drizzle-orm"

import { projectPhases } from "@/db/schema"
import type { MissingAnswer, WorthALook } from "@/lib/completeness"
import { isOpenStatus } from "@/lib/minutes/steps"
import {
  answerPlace,
  completenessPath,
  missingAnswerPath,
  toolPath,
} from "@/lib/project-paths"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { finishedItems } from "@/server/minutes/finished-items"
import { namesOf } from "@/server/minutes/minutes-people"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject } from "@/server/projects/with-project"

import { mayCheckCompleteness } from "./may-check-completeness"
import { workOf, type ScreenWork, type WrongAnswers } from "./phase-work"
import { readShownScreen } from "./shown-screen"

export type Completeness = {
  phase: Phase
  missing: MissingAnswer[]
  worthALook: WorthALook[]
}

type Of = { ctx: ActionContext & { database: Transaction }; projectId: string }

type Screen = ScreenWork & { wrongAnswers: WrongAnswers | undefined }

const placeOf = ({ projectId }: Of, screen: ScreenWork) => ({
  where: toolTitle(screen),
  path: toolPath(projectId, screen.toolId),
})

type FromScreen = {
  missing: MissingAnswer[]
  ends: (WorthALook & { kind: LooseEndKind })[]
  comments: WorthALook[]
}

async function ofScreen(of: Of, screen: Screen): Promise<FromScreen> {
  const { ctx, projectId } = of
  const { recordId, toolId, wrongAnswers } = screen
  const { where, path } = placeOf(of, screen)

  if (!recordId || !wrongAnswers) {
    return {
      missing: [{ screen: where, path, answer: "-", problem: "Not started" }],
      ends: [],
      comments: [],
    }
  }

  // The screen as its page has it, with the rows its grids follow and those the
  // project's route does not need.
  const shown = await readShownScreen({ ctx, input: { projectId, toolId } })

  if (!shown) {
    throw projectNotFound()
  }

  const { tool, live } = shown
  const { errors, values } = wrongAnswers
  const words = wordsOfErrors(tool.fields, values, errors)
  const threads = (await listComments({ ctx, input: { recordId } })) ?? []

  return {
    missing: errors.map((error, index) => ({
      screen: where,
      path: missingAnswerPath(projectId, toolId, answerPlace(error)),
      answer: words[index]!,
      problem: error.message,
    })),
    ends: looseEnds(tool, { values, live, missing: errors }).map(
      ({ kind, text }) => ({ kind, where, path, isMinutes: false, what: text })
    ),
    comments: threads
      .filter(({ resolvedAt }) => resolvedAt === null)
      .map(({ id, authorName, row }) => ({
        where,
        isMinutes: false,
        path: commentPath({ id: recordId, projectId, toolId }, id),
        what: `Comment by ${authorName}${row ? ` on ${row.name}` : ""}`,
      })),
  }
}

// The open tasks of the finished minutes of the phase.
async function tasksOf(
  { ctx, projectId }: Of,
  { workbook }: Phase
): Promise<WorthALook[]> {
  const items = await finishedItems(ctx.database, projectId)

  const tasks = items.filter(
    ({ kind, status, minutes }) =>
      kind === "task" && isOpenStatus(status) && minutes.workbook === workbook
  )

  // The name alone: the one the minutes keep has the person's roles after it.
  const names = await namesOf(
    ctx.database,
    tasks.flatMap(({ personId }) => personId ?? [])
  )

  return tasks.map(({ id, statement, personId, minutes }) => {
    const name = personId === null ? undefined : names.get(personId)

    return {
      where: minutes.title,
      isMinutes: true,
      path: `${completenessPath(projectId, workbook)}?minutes=${minutes.id}`,
      what: `Task ${id}: ${statement}${name ? `, ${name}` : ""}`,
    }
  })
}

// Everything that is missing in an open phase, exactly as its page counts it, and what
// else looks unfinished. Worked out each time and never saved: it informs, and blocks
// nothing. Refused as if it did not exist for whoever may not open it.
export async function readCompleteness({
  ctx: { database, actor },
  input: { projectId, workbook },
}: {
  ctx: ActionContext
  input: { projectId: string; workbook: string }
}): Promise<Completeness> {
  // All of it at one moment, as the phase's page.
  return database.transaction(
    async (transaction) => {
      const ctx = { database: transaction, actor }
      const opened = await openProject({ ctx, input: { projectId } })
      const track = opened.project.serviceTrack
      const phase = phaseOfRoute(track, workbook)

      if (!phase) {
        throw projectNotFound()
      }

      const [stored] = await transaction
        .select({ state: projectPhases.state })
        .from(projectPhases)
        .where(
          and(
            eq(projectPhases.projectId, projectId),
            eq(projectPhases.workbook, phase.workbook)
          )
        )

      if (
        !(await mayCheckCompleteness(transaction, { opened, phase: stored }))
      ) {
        throw projectNotFound()
      }

      const of = { ctx, projectId }

      const work = await workOf(transaction, {
        projectId,
        track,
        workbook: phase.workbook,
      })

      const found: FromScreen[] = []

      for (const screen of work.screens) {
        found.push(
          await ofScreen(of, {
            ...screen,
            wrongAnswers: work.wrongAnswers.get(screen.toolId),
          })
        )
      }

      const ends = found.flatMap((each) => each.ends)

      return {
        phase,
        missing: found.flatMap(({ missing }) => missing),
        worthALook: [
          ...looseEndKinds.flatMap((kind) =>
            ends.flatMap(({ kind: its, ...row }) => (its === kind ? [row] : []))
          ),
          ...found.flatMap(({ comments }) => comments),
          ...(await tasksOf(of, phase)),
        ],
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
