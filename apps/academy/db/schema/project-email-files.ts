import { files } from "@imhogen/engine/db/schema"
import { sql } from "drizzle-orm"
import {
  check,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core"

import { emailPickKinds } from "../project-email-lists"
import { projectEmails } from "./project-emails"

export const projectEmailFileKindEnum = pgEnum(
  "project_email_file_kind",
  emailPickKinds
)

// The PDFs attached to an official email (server/project-emails/). In a draft, each row is
// only a pick pointing at a screen, uploaded PDF, thesis or minutes; no PDF is made yet.
// As the email moves to Sending, each PDF is made and stored as a private file, its name
// and file ID are written here, and a database rule keeps the rows from then on
// (0041_project_email_files.sql).
export const projectEmailFiles = pgTable(
  "project_email_files",
  {
    emailId: uuid("email_id")
      .notNull()
      .references(() => projectEmails.id, { onDelete: "cascade" }),
    place: integer().notNull(),
    kind: projectEmailFileKindEnum().notNull(),
    targetId: text("target_id").notNull(),
    // Shown if the pick later leaves the project before the email is sent.
    pickName: text("pick_name").notNull(),
    // Set as the email moves to Sending, and kept for good.
    fileName: text("file_name"),
    fileId: uuid("file_id").references(() => files.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    primaryKey({ columns: [table.emailId, table.place] }),
    unique("project_email_files_pick_unique").on(
      table.emailId,
      table.kind,
      table.targetId
    ),
    check("project_email_files_place", sql`${table.place} BETWEEN 1 AND 10`),
    check(
      "project_email_files_stored",
      sql`(${table.fileName} IS NULL) = (${table.fileId} IS NULL)`
    ),
  ]
)

export type ProjectEmailFile = typeof projectEmailFiles.$inferSelect
