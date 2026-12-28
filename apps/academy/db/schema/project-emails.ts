import { notSystemPerson, people, projects } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { emailTemplateKeys, projectEmailStates } from "../project-email-lists"

export const projectEmailTemplateEnum = pgEnum(
  "project_email_template",
  emailTemplateKeys
)

export const projectEmailStateEnum = pgEnum(
  "project_email_state",
  projectEmailStates
)

// One official email of a project (server/project-emails/). What people type is a draft
// that may be incomplete. As it is sent, what goes out is stored beside it, and from then
// on the database keeps everything but the state, the last try and the time of sending as
// written (0036_project_emails.sql).
export const projectEmails = pgTable(
  "project_emails",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    template: projectEmailTemplateEnum().notNull(),
    state: projectEmailStateEnum().notNull().default("draft"),
    // As typed, with the markers in them.
    recipientName: text("recipient_name").notNull().default(""),
    organisation: text().notNull().default(""),
    recipientEmail: text("recipient_email").notNull().default(""),
    copiesTo: text("copies_to").notNull().default(""),
    subject: text().notNull().default(""),
    message: text().notNull().default(""),
    // One for each time the dialog New email opens, so pressing Create twice makes one.
    dialogId: uuid("dialog_id").notNull().unique(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    changedBy: uuid("changed_by")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    // The version of the draft: a save over an older one is refused.
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    // What goes out, stored before it is handed to the provider.
    sentSubject: text("sent_subject"),
    sentMessage: text("sent_message"),
    senderLine: text("sender_line"),
    replyLine: text("reply_line"),
    sentCopies: jsonb("sent_copies").$type<string[]>(),
    replyTo: text("reply_to"),
    senderId: uuid("sender_id").references(() => people.id, {
      onDelete: "restrict",
    }),
    senderName: text("sender_name"),
    firstTriedAt: timestamp("first_tried_at", { withTimezone: true }),
    lastTriedAt: timestamp("last_tried_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    index("project_emails_project_idx").on(table.projectId, table.state),
    // How many a person sent in a day.
    index("project_emails_sender_idx").on(table.senderId, table.firstTriedAt),
    check("project_emails_not_system", notSystemPerson(table.createdBy)),
    check(
      "project_emails_lengths",
      sql`char_length(${table.recipientName}) <= 120
        AND char_length(${table.organisation}) <= 160
        AND char_length(${table.subject}) <= 200
        AND char_length(${table.message}) <= 10000`
    ),
    // A draft has nothing of what goes out, and any other has all of it.
    check(
      "project_emails_stored",
      sql`num_nulls(${table.sentSubject}, ${table.sentMessage}, ${table.senderLine},
        ${table.replyLine}, ${table.sentCopies}, ${table.replyTo}, ${table.senderId},
        ${table.senderName}, ${table.firstTriedAt}, ${table.lastTriedAt})
        = CASE WHEN ${table.state} = 'draft' THEN 10 ELSE 0 END`
    ),
    check(
      "project_emails_sent",
      sql`(${table.state} = 'sent') = (${table.sentAt} IS NOT NULL)`
    ),
  ]
)

export type ProjectEmail = typeof projectEmails.$inferSelect
