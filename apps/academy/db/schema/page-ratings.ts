import { sql } from "drizzle-orm"
import {
  check,
  date,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core"

import { pageAnswers } from "../page-rating-lists"

export const pageAnswerEnum = pgEnum("page_answer", pageAnswers)

// How many visitors gave each answer to "Was this page helpful?", for each page and day in
// UTC. It holds nothing about who answered.
export const pageRatings = pgTable(
  "page_ratings",
  {
    // The address of the page, such as "/faq".
    page: text().notNull(),
    day: date().notNull(),
    answer: pageAnswerEnum().notNull(),
    count: integer().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.page, table.day, table.answer] }),
    check("page_ratings_count", sql`${table.count} > 0`),
  ]
)
