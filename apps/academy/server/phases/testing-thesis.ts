import type { Database } from "@/db"
import {
  chapterReviews,
  toolRecords,
  type JsonObject,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { LastPhaseApproved } from "@/lib/gate"
import { passingParityAnswers } from "@/lib/parity-index"
import { isChapter } from "@/lib/thesis"
import { passingTagAnswers } from "@/lib/tag-parity"
import { PARITY_INDEX, TAG_PARITY } from "@/lib/tool-id"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"
import { reviewedChaptersOf } from "@/server/thesis/reviewed-chapters"

import { neededScreensOf } from "./phase-work"

// The screen of a last phase that compares the earlier ones, with all its checks passed.
const passingAnswers = new Map<
  string,
  (approvedWork: LastPhaseApproved) => JsonObject
>([
  [PARITY_INDEX, passingParityAnswers],
  [TAG_PARITY, passingTagAnswers],
])

// Approves every chapter as it is now, without the steps that lead there.
export async function approveChapters(
  database: Database,
  {
    projectId,
    track: serviceTrack,
    by,
    at,
  }: { projectId: string; track: ServiceTrack; by: string; at: Date }
): Promise<void> {
  const now = await reviewedChaptersOf(database, {
    id: projectId,
    serviceTrack,
  })

  await database.insert(chapterReviews).values(
    now.flatMap(({ chapter: { toolId }, content, handOvers }) =>
      content
        ? [
            {
              projectId,
              toolId,
              number: (handOvers.at(-1)?.number ?? 0) + 1,
              contentHash: content.hash,
              sources: content.sources,
              handedOverBy: by,
              handedOverAt: at,
              decision: "approved" as const,
              decidedBy: by,
              decidedAt: at,
            },
          ]
        : []
    )
  )
}

// Every chapter a project's thesis needs, complete, approved and submitted, for a last
// phase that a test puts in review by hand. Nothing for any other phase.
export async function submitThesis(
  database: Database,
  {
    by,
    at,
    ...of
  }: {
    projectId: string
    track: ServiceTrack
    workbook: Workbook
    by: string
    at: Date
  }
): Promise<void> {
  const needed = await neededScreensOf(database, of)

  for (const { toolId } of needed) {
    const answersFor = passingAnswers.get(toolId)

    if (!answersFor) {
      continue
    }

    const approvedWork = await approvedWorkForLastPhase(database, {
      id: of.projectId,
      serviceTrack: of.track,
    })

    await database.insert(toolRecords).values({
      projectId: of.projectId,
      toolId,
      state: "submitted",
      payload: answersFor(approvedWork),
      submittedBy: by,
      submittedAt: at,
    })
  }

  const chapters = needed.filter(({ toolId }) => isChapter(toolId))

  for (const { toolId } of chapters) {
    const offered = await offeredTo(database, of.projectId, toolId)

    await database.insert(toolRecords).values({
      projectId: of.projectId,
      toolId,
      state: "submitted",
      payload: {
        sections: [
          {
            heading: "Summary",
            text: "It works.",
            // One that is about approved work picks some.
            ...(offered?.needsPart && { approved: offered.parts[0] }),
          },
        ],
      },
      submittedBy: by,
      submittedAt: at,
    })
  }

  if (chapters.length > 0) {
    await approveChapters(database, { ...of, by, at })
  }
}
