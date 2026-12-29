import type { ProjectEmailState } from "@/db/project-email-lists"

import type { EmailFacts, EmailShown, EmailValues } from "./rules"

export type { ProjectEmailState }

// What the pages of the official emails are given (server/project-emails/read-emails.ts).

export type EmailLine = {
  id: string
  subject: string
  recipientName: string
  organisation: string
  by: string
  at: Date
  state: ProjectEmailState
}

export type EmailList = {
  // Left out for whoever may not read drafts.
  drafts?: EmailLine[]
  sent: EmailLine[]
  mayWrite: boolean
}

export type DraftEmail = {
  kind: "draft"
  id: string
  savedAt: string
  values: EmailValues
  facts: EmailFacts
  hasSupervisor: boolean
  may: { write: boolean; send: boolean; delete: boolean }
}

// Without the addresses for whoever may not read them.
export type FrozenEmail = Omit<
  EmailShown,
  "recipientEmail" | "copies" | "replyTo" | "replyLine"
> &
  Partial<
    Pick<EmailShown, "recipientEmail" | "copies" | "replyTo" | "replyLine">
  > & {
    kind: "frozen"
    id: string
    state: Exclude<ProjectEmailState, "draft">
    sentBy: string
    sentAt: Date | null
    mayTryAgain: boolean
  }
