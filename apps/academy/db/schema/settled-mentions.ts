import {
  notSystemPerson,
  people,
  recordComments,
} from "@imhogen/engine/db/schema"
import {
  check,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

// The mentions a person said they are done with, one row for each thread of comments.
// Every mention in the thread up to `coveredAt` is settled; a later one is not. It is
// the person's own note, as a read line in the bell is, so it has no audit line.
export const settledMentions = pgTable(
  "settled_mentions",
  {
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    // The comment that starts the thread.
    threadId: uuid("thread_id")
      .notNull()
      .references(() => recordComments.id, { onDelete: "cascade" }),
    // When the newest comment it covers was written, as the database has it.
    coveredAt: timestamp("covered_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.personId, table.threadId] }),
    index("settled_mentions_thread_id_idx").on(table.threadId),
    check("settled_mentions_not_system", notSystemPerson(table.personId)),
  ]
)
