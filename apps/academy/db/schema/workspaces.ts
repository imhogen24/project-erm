import {
  notSystemPerson,
  people,
  type JsonValue,
} from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { planKeys, type OwnLimits } from "../plans"

export const workspacePlanEnum = pgEnum("workspace_plan", planKeys)

// Where a student team's work sits, such as "KNUST MechEng Capstone 2026". It
// stores its plan's key and its own limits, never a copy of the plan
// (db/plans.ts). An empty plan_ends_on means the plan does not end.
export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    plan: workspacePlanEnum().notNull().default("academy_free"),
    planEndsOn: date("plan_ends_on", { mode: "string" }),
    ownLimits: jsonb("own_limits").$type<OwnLimits>().notNull().default({}),
    // Whether every active project in this workspace needs finished review or
    // defense minutes before a phase can be approved.
    requiresReviewMinutes: boolean("requires_review_minutes")
      .notNull()
      .default(false),
    reviewMinutesChangedBy: uuid("review_minutes_changed_by").references(
      () => people.id,
      { onDelete: "restrict" }
    ),
    reviewMinutesChangedAt: timestamp("review_minutes_changed_at", {
      withTimezone: true,
    }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "workspaces_name_length",
      sql`char_length(${table.name}) BETWEEN 1 AND 80`
    ),
    check(
      "workspaces_review_minutes_changed",
      sql`(${table.reviewMinutesChangedAt} IS NULL) = (${table.reviewMinutesChangedBy} IS NULL)`
    ),
  ]
)

export type Workspace = typeof workspaces.$inferSelect

// The owner is the person who made the workspace. A member was added to it.
export const workspaceRoles = ["owner", "member"] as const

export type WorkspaceRole = (typeof workspaceRoles)[number]

export const workspaceRoleEnum = pgEnum("workspace_role", workspaceRoles)

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    role: workspaceRoleEnum().notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.personId] }),
    index("workspace_members_person_id_idx").on(table.personId),
    check("workspace_members_not_system", notSystemPerson(table.personId)),
  ]
)

export const workspaceActions = [
  "created",
  "member_added",
  "plan_changed",
  "own_limits_changed",
  "member_removed",
  "review_minutes_changed",
  // An entry of its own standards library (server/standards/).
  "standard_added",
  "standard_changed",
  "standard_removed",
  // The purchase of a plan (server/plans/): started, changed before money counted,
  // cancelled before it was settled, or refunded.
  "purchase_started",
  "purchase_changed",
  "purchase_cancelled",
  "plan_refunded",
] as const

export const workspaceActionEnum = pgEnum("workspace_action", workspaceActions)

// One line per change to a workspace. A database rule refuses any UPDATE or
// DELETE on it, so a line can be added but never changed. The shared audit log
// is not used, because each of its lines needs a project. `person_id` is the
// member a line is about.
export const workspaceLog = pgTable(
  "workspace_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    action: workspaceActionEnum().notNull(),
    personId: uuid("person_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    oldValue: jsonb("old_value").$type<JsonValue>(),
    newValue: jsonb("new_value").$type<JsonValue>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("workspace_log_workspace_id_idx").on(table.workspaceId)]
)
