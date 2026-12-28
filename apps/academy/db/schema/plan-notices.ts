import {
  date,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { planNoticeKinds } from "../closing-lists"
import { workspaces } from "./workspaces"

export const planNoticeKindEnum = pgEnum("plan_notice_kind", planNoticeKinds)

// Each message sent to a workspace about its paid plan ending or having ended. The key
// is the workspace, the last day and which message, so two hourly runs at once send one,
// and adding weeks starts the count again for the new last day.
export const planEndNotices = pgTable(
  "plan_end_notices",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "restrict" }),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    kind: planNoticeKindEnum().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.endsOn, table.kind] }),
  ]
)

export type PlanEndNotice = typeof planEndNotices.$inferSelect
