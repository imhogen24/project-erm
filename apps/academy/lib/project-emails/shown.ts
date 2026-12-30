import type { EmailPickKind, ProjectEmailState } from "@/db/project-email-lists"

import type { StateOf } from "@/lib/states"

import type { EmailFacts, EmailShown, EmailValues } from "./rules"

export type { EmailPickKind, ProjectEmailState }

// What the pages of the official emails are given (server/project-emails/read-emails.ts).

export type EmailLine = {
  id: string
  subject: string
  recipientName: string
  organisation: string
  pdfCount: number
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

export type PdfState = StateOf<"pdf">

// One thing that may be ticked in Attach PDFs.
export type AttachableOption = {
  kind: EmailPickKind
  targetId: string
  name: string
  // Shown under the name in the dialog. Left out where that is its state.
  detail?: string
  // Shown in the draft's PDFs table.
  from: string
  // Left out for an uploaded file, which has none.
  state?: PdfState
  href: string
}

export type AttachableGroup = {
  heading: string
  items: AttachableOption[]
}

// One row of the box PDFs on a draft. If the pick is no longer in the project, `href` is
// absent and `isMissing` is true.
export type DraftAttachment = {
  kind: EmailPickKind
  targetId: string
  name: string
  from: string
  state?: PdfState
  href?: string
  isMissing: boolean
}

// One stored PDF on a sent, sending or not-sent email.
export type FrozenAttachment = {
  place: number
  fileName: string
}

export type DraftEmail = {
  kind: "draft"
  id: string
  savedAt: string
  values: EmailValues
  facts: EmailFacts
  hasSupervisor: boolean
  files: DraftAttachment[]
  attachable: AttachableGroup[]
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
    files: FrozenAttachment[]
    mayTryAgain: boolean
    mayCopy: boolean
  }
