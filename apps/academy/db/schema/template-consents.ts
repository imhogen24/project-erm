import { notSystemPerson, people } from "@imhogen/engine/db/schema"
import {
  check,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { portfolios } from "./portfolios"

// Which students agreed that IMHOGEN may use their finished project as a template. No row
// means not agreed, and taking it back deletes the row. It only records the choice:
// nothing in the app copies anything.
export const templateConsents = pgTable(
  "template_consents",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => portfolios.projectId, { onDelete: "restrict" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    agreedAt: timestamp("agreed_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.personId] }),
    check("template_consents_not_system", notSystemPerson(table.personId)),
  ]
)
