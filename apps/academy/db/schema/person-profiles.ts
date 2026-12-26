import { notSystemPerson, people } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { departments, personas } from "../person-lists"

export const personaEnum = pgEnum("persona", personas)

export const departmentEnum = pgEnum("department", departments)

// Who a person is, as they said on Set up your account. A person with no row
// has not set up their account yet. Two people may give the same phone, which
// is always a plus sign and digits, such as +233241234567.
export const personProfiles = pgTable(
  "person_profiles",
  {
    personId: uuid("person_id")
      .primaryKey()
      .references(() => people.id, { onDelete: "restrict" }),
    persona: personaEnum().notNull(),
    phone: text().notNull(),
    university: text().notNull(),
    department: departmentEnum().notNull(),
    filledInAt: timestamp("filled_in_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("person_profiles_not_system", notSystemPerson(table.personId)),
    check(
      "person_profiles_phone_form",
      sql`${table.phone} ~ '^\\+[1-9][0-9]{1,14}$'`
    ),
    check(
      "person_profiles_university_length",
      sql`char_length(${table.university}) BETWEEN 1 AND 120`
    ),
  ]
)

export type PersonProfile = typeof personProfiles.$inferSelect
