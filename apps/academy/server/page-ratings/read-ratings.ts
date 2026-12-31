import type { ActionContext } from "@imhogen/engine/context"
import { eq, sql } from "drizzle-orm"

import { pageAnswers } from "@/db/page-rating-lists"
import { pageRatings } from "@/db/schema"
import type { PageRating, RatingCount } from "@/lib/page-rating"
import { requireFeedbackStaff } from "@/server/app-feedback/lock-feedback"

import { dayInUtc } from "./visitor-limit"

const DAY_MS = 24 * 60 * 60 * 1000

// How a page was rated, for IMHOGEN's staff alone: each answer in the last 30 days, today
// among them, and in all. Empty until somebody answered.
export async function readPageRatings({
  ctx: { database, actor },
  input: { page },
  now = new Date(),
}: {
  ctx: ActionContext
  input: Pick<PageRating, "page">
  now?: Date
}): Promise<RatingCount[]> {
  await requireFeedbackStaff(database, actor)

  const firstDay = dayInUtc(new Date(now.getTime() - 29 * DAY_MS))

  const rows = await database
    .select({
      answer: pageRatings.answer,
      last30Days:
        sql`coalesce(sum(${pageRatings.count}) FILTER (WHERE ${pageRatings.day} >= ${firstDay}), 0)`.mapWith(
          Number
        ),
      inAll: sql`sum(${pageRatings.count})`.mapWith(Number),
    })
    .from(pageRatings)
    .where(eq(pageRatings.page, page))
    .groupBy(pageRatings.answer)

  return rows.length === 0
    ? []
    : pageAnswers.map(
        (answer) =>
          rows.find((row) => row.answer === answer) ?? {
            answer,
            last30Days: 0,
            inAll: 0,
          }
      )
}
