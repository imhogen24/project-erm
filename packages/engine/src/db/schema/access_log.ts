import { pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { people, projects } from "./access"
import { roleColumn } from "./app-lists"

export const accessActions = [
  "invited",
  "roles_added",
  "roles_removed",
  "invite_accepted",
  "signed_in",
  "signed_out",
  // A client made their own account at /sign-up.
  "signed_up",
  // An unused invite stopped working because a newer one replaced it.
  "invite_withdrawn",
] as const

export type AccessAction = (typeof accessActions)[number]

export const accessActionEnum = pgEnum("access_action", accessActions)

export const accessLog = pgTable("access_log", {
  id: uuid().primaryKey().defaultRandom(),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => people.id, { onDelete: "restrict" }),
  action: accessActionEnum().notNull(),
  personId: uuid("person_id").references(() => people.id, {
    onDelete: "restrict",
  }),
  email: text().notNull(),
  // Signing in or out belongs to no project, so these two stay empty then.
  // A role line with no project is a company-wide role.
  projectId: uuid("project_id").references(() => projects.id, {
    onDelete: "restrict",
  }),
  roles: roleColumn().array(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})
