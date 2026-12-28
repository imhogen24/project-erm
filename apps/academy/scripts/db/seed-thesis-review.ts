import type { ActionContext } from "@imhogen/engine/context"

import type { FeedbackSource } from "@/db/thesis-lists"
import type { OwnerRole } from "@/lib/thesis-feedback"
import { toolIdOf } from "@/lib/tool-id"
import {
  answerFeedback,
  closeFeedback,
  logFeedback,
} from "@/server/thesis/feedback"
import {
  readChapterReview,
  readThesisReview,
} from "@/server/thesis/read-review"
import { approveChapter, handOverChapter } from "@/server/thesis/review-chapter"

import { workingDaysBefore } from "./seed-supervisors"

const chapter = (id: string) => toolIdOf("02G", id)

export type ReviewedChapter = {
  toolId: string
  // How many working days before seeding each step was.
  handedOver: number
  approved?: number
}

const reviews: ReviewedChapter[] = [
  { toolId: chapter("CH-03"), handedOver: 5, approved: 4 },
  { toolId: chapter("CH-04"), handedOver: 2 },
]

export type FeedbackPoint = {
  saidBy: FeedbackSource
  comment: string
  chapters: string[]
  owners: OwnerRole[]
  logged: number
  answered?: { text: string; daysAgo: number }
  closed?: number
}

// The four points of the sheet, tab P7.2 of 02G.
const points: readonly FeedbackPoint[] = [
  {
    saidBy: "supervisor",
    comment:
      "Include explicit comparison of Believe Score vs. Weighted Pugh in Ch 2.",
    chapters: [chapter("CH-04")],
    owners: ["DE"],
    logged: 5,
    answered: {
      text: "Added Table 2.4 comparing C1–C3 Believe (0.817) & Pugh totals.",
      daysAgo: 4,
    },
    closed: 3,
  },
  {
    saidBy: "supervisor",
    comment:
      "Show hand-calc vs. FEA equation derivations step-by-step for MM-3 shaft.",
    chapters: [chapter("CH-05"), chapter("CH-06")],
    owners: ["AN"],
    logged: 4,
    answered: {
      text: "Inserted full torsion derivation & ASME V&V 10 <5% table.",
      daysAgo: 3,
    },
    closed: 2,
  },
  {
    saidBy: "panel",
    comment:
      "Verify Rev B BOM cost stays <= GHS 4,200 after ECO-P6-01 PU spacer seal.",
    chapters: [chapter("CH-07"), chapter("CH-08")],
    owners: ["CA", "TE"],
    logged: 3,
    answered: {
      text: "Confirming PU seal cost delta (+GHS 25) keeps BOM at GHS 4,150.",
      daysAgo: 1,
    },
  },
  {
    saidBy: "panel",
    comment:
      "Add photorealistic CAD render beside physical prototype photo on cover.",
    chapters: [chapter("CH-01")],
    owners: ["PL"],
    logged: 3,
  },
]

// The reviews and the feedback of the sample thesis, through the app's own steps. Each
// runs only on what is not there yet, so what someone did by hand stays.
export async function seedThesisReview(
  projectId: string,
  {
    team,
    lecturer,
    reviewed = reviews,
    feedback = points,
  }: {
    team: ActionContext
    lecturer: ActionContext
    reviewed?: readonly ReviewedChapter[]
    // By default those of the product design sheet.
    feedback?: readonly FeedbackPoint[]
  }
): Promise<void> {
  const today = new Date()
  const daysAgo = (days: number) => workingDaysBefore(days, today)

  const read = () => readThesisReview({ ctx: team, input: { projectId } })

  // Someone took the team's lead off, or submitted the phase by hand.
  if (!(await read()).may.hand) {
    return
  }

  for (const { toolId, handedOver, approved } of reviewed) {
    const input = { projectId, toolId }
    const box = () => readChapterReview({ ctx: lecturer, input })
    const before = await box()

    if (before?.status !== "drafting" || before.review || !before.isComplete) {
      continue
    }

    await handOverChapter({ ctx: team, input, now: daysAgo(handedOver) })

    const after = await box()

    if (approved !== undefined && after?.hash) {
      await approveChapter({
        ctx: lecturer,
        input: { ...input, hash: after.hash, seen: "waiting" },
        now: daysAgo(approved),
      })
    }
  }

  if ((await read()).feedback.length > 0) {
    return
  }

  for (const { logged, answered, closed, ...said } of feedback) {
    await logFeedback({
      ctx: lecturer,
      input: { projectId, ...said, targetDate: "" },
      now: daysAgo(logged),
    })

    const point = (await read()).feedback.find(
      ({ comment }) => comment === said.comment
    )

    const of = { projectId, feedbackId: point!.id }

    if (answered) {
      await answerFeedback({
        ctx: team,
        input: { ...of, reason: answered.text },
        now: daysAgo(answered.daysAgo),
      })
    }

    if (closed !== undefined) {
      await closeFeedback({ ctx: lecturer, input: of, now: daysAgo(closed) })
    }
  }
}
