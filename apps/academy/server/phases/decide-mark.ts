import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { and, eq } from "drizzle-orm"

import { phaseMarks, type PhaseMark } from "@/db/schema"
import {
  askAgainFields,
  checkedFields,
  type MarkFields,
} from "@/lib/phase-fields"
import { markMessages } from "@/lib/phase-marks"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole } from "@/server/projects/project-people"
import { changeProject, type InProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { holdPhase } from "./hold-phase"
import { auditMark } from "./make-marks"
import { changeRefused, notOnTheTeam } from "./phase-errors"
import { assertSupervises } from "./supervises"
import {
  clearAnswered,
  tellAgreed,
  tellAnswered,
  tellAskedAgain,
} from "./tell-marks"

type Input = { projectId: string; markId: string }

// The mark on the page, held until the transaction ends. The caller has the project
// locked. Refused once it is closed.
async function holdMark(
  transaction: Transaction,
  { projectId, markId }: Input
): Promise<PhaseMark> {
  const [mark] = isUuid(markId)
    ? await transaction
        .select()
        .from(phaseMarks)
        .where(
          and(eq(phaseMarks.id, markId), eq(phaseMarks.projectId, projectId))
        )
        .for("update")
    : []

  if (!mark) {
    throw projectNotFound()
  }

  if (mark.closedAt) {
    throw changeRefused(markMessages.settledAlready)
  }

  return mark
}

const setMark = (
  { transaction }: InProject,
  { id }: PhaseMark,
  values: Partial<PhaseMark>
) => transaction.update(phaseMarks).set(values).where(eq(phaseMarks.id, id))

const NO_ANSWER = { answer: null, answeredBy: null, answeredAt: null }

const NO_COMMENT = { comment: null, askedAgainBy: null, askedAgainAt: null }

// Says what the team checked in a phase that used changed data: any student, whatever
// state the phase is in. It is no change of the phase, so its signatures stay. Only
// on an approved phase does somebody wait for it: the supervisor, who agrees.
export async function answerMark({
  ctx,
  input: { projectId, markId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Input & MarkFields
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, roles } = inside

    if (!roles.some(isStudentRole)) {
      throw notOnTheTeam()
    }

    const mark = await holdMark(transaction, { projectId, markId })

    if (mark.answeredAt) {
      throw changeRefused(markMessages.answeredAlready)
    }

    const parsed = checkedFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason: answer } = parsed.data
    const { phase, stored } = await holdPhase(inside, mark.workbook)

    await setMark(inside, mark, {
      answer,
      answeredBy: actor,
      answeredAt: now,
      ...NO_COMMENT,
    })
    await auditMark(inside, mark, { answer })

    if (stored.state === "approved") {
      await tellAnswered(inside, { phase, mark, answer })
    }
  })
}

type Decision = Input & {
  // When the answer on the page was given, so nobody decides another one unseen.
  answeredAt: Date
}

// The answer the supervisor has in front of them, held. Only the confirmed
// supervisor, and only while its phase is approved: one that is open or in review they
// approve or send back as a whole.
async function toSettle(inside: InProject, { answeredAt, ...input }: Decision) {
  await assertSupervises(inside)

  const mark = await holdMark(inside.transaction, input)

  if (mark.answeredAt?.getTime() !== answeredAt.getTime()) {
    throw changeRefused(markMessages.settledAlready)
  }

  const { phase, stored } = await holdPhase(inside, mark.workbook)

  if (stored.state !== "approved") {
    throw changeRefused(markMessages.notApproved)
  }

  return { mark, phase }
}

// Agrees that a phase still holds, which closes the mark.
export async function agreeMark({
  ctx,
  input: { projectId, markId, answeredAt },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { mark, phase } = await toSettle(inside, {
      projectId,
      markId,
      answeredAt,
    })

    await setMark(inside, mark, { closedBy: inside.actor, closedAt: now })
    await auditMark(inside, mark, { closed: "agreed" })
    await clearAnswered(inside.transaction, mark)
    await tellAgreed(inside, phase)
  })
}

// Asks the team to look again. Its answer is taken off, and stays in the audit log.
export async function askMarkAgain({
  ctx,
  input: { projectId, markId, answeredAt, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Decision & MarkFields
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { mark, phase } = await toSettle(inside, {
      projectId,
      markId,
      answeredAt,
    })

    const parsed = askAgainFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { reason: comment } = parsed.data

    await setMark(inside, mark, {
      ...NO_ANSWER,
      comment,
      askedAgainBy: inside.actor,
      askedAgainAt: now,
    })
    await auditMark(inside, mark, { answer: null, comment })
    await clearAnswered(inside.transaction, mark)
    await tellAskedAgain(inside, { phase, comment })
  })
}
