import type { Database } from "@/db"
import {
  chapterReviews,
  files,
  phaseReleases,
  toolRecords,
  type JsonObject,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { LastPhaseApproved } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { passingParityAnswers } from "@/lib/parity-index"
import { passingResearchAnswers } from "@/lib/research-parity"
import { passingResearchVaultAnswers } from "@/lib/research-vault"
import { passingTagAnswers } from "@/lib/tag-parity"
import { chaptersOf, isChapter } from "@/lib/thesis"
import {
  PARITY_INDEX,
  PORTFOLIO_LOCK,
  RESEARCH_PARITY,
  RESEARCH_VAULT,
  TAG_PARITY,
  VAULT_LOCK,
} from "@/lib/tool-id"
import { passingVaultAnswers } from "@/lib/vault-lock"
import { sampleHours } from "@/scripts/db/lock-answers"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"
import { reviewedChaptersOf } from "@/server/thesis/reviewed-chapters"

import { neededScreensOf } from "./phase-work"

// The screens of a last phase that read the earlier ones, with all their checks passed.
const passingAnswers = new Map<
  string,
  (approvedWork: LastPhaseApproved) => JsonObject
>([
  [PARITY_INDEX, passingParityAnswers],
  [TAG_PARITY, passingTagAnswers],
  [RESEARCH_PARITY, passingResearchAnswers],
  [RESEARCH_VAULT, passingResearchVaultAnswers],
  [VAULT_LOCK, passingVaultAnswers],
])

// P7.3 with nothing wrong. Its slides are a PDF of the project, as the save asks for, with
// no content behind it.
export async function passingLockAnswers(
  database: Database,
  { projectId, by }: { projectId: string; by: string }
): Promise<JsonObject> {
  const [slides] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: `defence-slides--${crypto.randomUUID()}.pdf`,
      name: "defence-slides.pdf",
      size: 2048,
      contentType: "application/pdf",
      uploadedBy: by,
      projectId,
    })
    .returning({ id: files.id })

  return { slides: `file:${slides!.id}`, hours: sampleHours }
}

// Yes to the whole release list of a phase, as a student answers it.
export async function tickReleases(
  database: Database,
  {
    projectId,
    workbook,
    by,
    at,
  }: { projectId: string; workbook: Workbook; by: string; at: Date }
): Promise<void> {
  const { releases } = gateOf(workbook)

  if (releases.length > 0) {
    await database
      .insert(phaseReleases)
      .values(
        releases.map(({ id: item }) => ({
          projectId,
          workbook,
          item,
          isChecked: true,
          changedBy: by,
          changedAt: at,
        }))
      )
      .onConflictDoNothing()
  }
}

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

// Every screen a last phase needs, complete, approved and submitted, and its release list
// answered, for one that a test puts in review by hand. Nothing for any other phase.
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

  if (needed.some(({ toolId }) => toolId === PORTFOLIO_LOCK)) {
    await database.insert(toolRecords).values({
      projectId: of.projectId,
      toolId: PORTFOLIO_LOCK,
      state: "submitted",
      payload: await passingLockAnswers(database, {
        projectId: of.projectId,
        by,
      }),
      submittedBy: by,
      submittedAt: at,
    })
  }

  if (chaptersOf(of.workbook).length > 0) {
    await tickReleases(database, { ...of, by, at })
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
