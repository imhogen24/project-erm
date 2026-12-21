import { sql } from "drizzle-orm"
import {
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { notSystemPerson, people, projects } from "./access"
import { toolRecords } from "./records"

export const notificationKinds = [
  "new_request",
  "assigned",
  "approval_needed",
  "tool_open",
  "change_waiting",
  "change_decided",
  "email_bounced",
  "client_slots_ready",
  "client_brief_ready",
  "client_responded",
  "intake_failed",
  "email_unconfirmed",
  // An approver sent a submitted record back to its writer.
  "sent_back",
  // Someone on the team commented on a tool, or replied to a comment.
  "commented",
  "comment_replied",
  // The client sent D1.1 again after a change request was approved.
  "client_changed",
  // A record signed in turn waits for this person's signature.
  "signature_needed",
  // The client was reminded about a contract they have not answered yet.
  "follow_up_sent",
  // A contract sent for signature is still not fully signed after 7 days.
  "signature_overdue",
  // A milestone's D3.7 check is open: the FO is reminded to check the bank.
  "bank_check_due",
  // A locked record told the people it names what it decided, such as
  // D3.10's next phase may start.
  "lock_announced",
  // A submitted record told the people it names what it reports, such as
  // D8.1's breakdown that held up the shift.
  "submit_announced",
  // A saved draft told the people it names of a row they must hear of, such
  // as D11.2's point that arrived damaged.
  "row_announced",
  "audit_due",
  // D12.5 set a 6-month reminder to pitch the maintenance package.
  "maintenance_pitch_due",
] as const

export type NotificationKind = (typeof notificationKinds)[number]

export const notificationKindEnum = pgEnum(
  "notification_kind",
  notificationKinds
)

// One row per person per dashboard notification. A database rule refuses any
// DELETE, and an UPDATE may only set an empty read_at, so a notification is
// never removed, only marked read. The path is inside the app, for example
// "/projects/<id>/tools/D1.2". The system person never receives one.
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    kind: notificationKindEnum().notNull(),
    title: text().notNull(),
    text: text(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "restrict",
    }),
    recordId: uuid("record_id").references(() => toolRecords.id, {
      onDelete: "restrict",
    }),
    path: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("notifications_person_id_created_at_idx").on(
      table.personId,
      table.createdAt.desc()
    ),
    check("notifications_not_system", notSystemPerson(table.personId)),
    check(
      "notifications_path_in_app",
      sql`${table.path} LIKE '/%' AND ${table.path} NOT LIKE '//%'`
    ),
  ]
)
