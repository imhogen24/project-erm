import { sql } from "drizzle-orm"

import type { Database } from "@/db"
import { pageRatings } from "@/db/schema"
import { pageRating, type RatingState } from "@/lib/page-rating"

import { dayInUtc, mayAnswer } from "./visitor-limit"

// Counts one answer to "Was this page helpful?", in one step, so two at the same moment are
// two. Nothing about the visitor is kept with it. An answer that is refused counts nothing.
export async function ratePage(
  database: Database,
  {
    input,
    address,
    secret,
    now = new Date(),
  }: {
    // What the form sent. Anybody may send anything.
    input: unknown
    // Where it came from, or nothing where no host says so, and then there is no limit.
    address?: string
    secret: string
    now?: Date
  }
): Promise<Exclude<RatingState, "asked">> {
  const parsed = pageRating.safeParse(input)

  if (!parsed.success) {
    return "failed"
  }

  return database.transaction(async (transaction) => {
    if (
      address !== undefined &&
      !(await mayAnswer(transaction, { address, secret, now }))
    ) {
      return "too_many"
    }

    await transaction
      .insert(pageRatings)
      .values({ ...parsed.data, day: dayInUtc(now), count: 1 })
      .onConflictDoUpdate({
        target: [pageRatings.page, pageRatings.day, pageRatings.answer],
        set: { count: sql`${pageRatings.count} + 1` },
      })

    return "thanked"
  })
}
