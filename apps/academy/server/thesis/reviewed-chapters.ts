import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray } from "drizzle-orm"

import {
  chapterReviews,
  defenceFeedback,
  type ChapterReview,
} from "@/db/schema"
import type { ThesisSummary } from "@/lib/gate"
import {
  reviewOf,
  type ChapterContent,
  type ReviewedChapter,
} from "@/lib/thesis-review"
import { feedbackId } from "@/lib/thesis-feedback"

import type { ProjectOnRoute } from "./approved-work"
import { contentOf } from "./chapter-content"
import {
  thesisChaptersOf,
  type Thesis,
  type ThesisChapter,
} from "./read-thesis"

export type ChapterNow = {
  chapter: ThesisChapter
  content?: ChapterContent
  reviewed: ReviewedChapter<ChapterReview>
  handOvers: ChapterReview[]
}

// Chapters of a thesis that was read, each with its content and where its review stands.
export async function withReviews(
  database: Reader,
  projectId: string,
  { chapters, limitations }: Pick<Thesis, "chapters" | "limitations">
): Promise<ChapterNow[]> {
  const rows = await database
    .select()
    .from(chapterReviews)
    .where(
      and(
        eq(chapterReviews.projectId, projectId),
        inArray(
          chapterReviews.toolId,
          chapters.map(({ toolId }) => toolId)
        )
      )
    )
    .orderBy(asc(chapterReviews.toolId), asc(chapterReviews.number))

  return chapters.map((chapter) => {
    const content = contentOf(chapter, limitations)
    const handOvers = rows.filter(({ toolId }) => toolId === chapter.toolId)

    return {
      chapter,
      content,
      handOvers,
      reviewed: reviewOf({
        isLeftOut: chapter.leftOut !== undefined,
        content,
        handOvers,
      }),
    }
  })
}

// The chapters of a project as they are now, or only those of these screens. It checks
// nobody's rights: the caller does.
export const reviewedChaptersOf = async (
  database: Reader,
  project: ProjectOnRoute,
  only?: readonly string[]
): Promise<ChapterNow[]> =>
  withReviews(
    database,
    project.id,
    await thesisChaptersOf(database, project, only)
  )

// What the checks of the last phase read, and the content of every needed chapter, which
// the team's signatures count for.
export async function thesisWorkOf(
  database: Reader,
  project: ProjectOnRoute
): Promise<{ summary: ThesisSummary; contents: string[] }> {
  const needed = (await reviewedChaptersOf(database, project)).filter(
    ({ chapter }) => chapter.leftOut === undefined
  )

  const points = await database
    .select({
      number: defenceFeedback.number,
      closedAt: defenceFeedback.closedAt,
    })
    .from(defenceFeedback)
    .where(eq(defenceFeedback.projectId, project.id))
    .orderBy(asc(defenceFeedback.number))

  return {
    summary: {
      chapters: needed.map(({ chapter: { id }, reviewed }) => ({
        id,
        isApproved: reviewed.review === "approved",
      })),
      feedback: points.map(({ number, closedAt }) => ({
        id: feedbackId(number),
        isClosed: closedAt !== null,
      })),
    },
    contents: needed.map(
      ({ chapter: { toolId }, content }) =>
        `chapter ${toolId} ${content?.hash ?? "-"}`
    ),
  }
}
