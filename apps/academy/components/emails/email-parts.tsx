import type { ReactNode } from "react"

import { LookDetail, LookDetails, LookUnder } from "@/components/look/details"
import { LookPanel } from "@/components/look/panel"
import { LookPart } from "@/components/look/part"
import {
  recipientText,
  stateNames,
  type EmailShown,
} from "@/lib/project-emails/rules"
import type { ProjectEmailState } from "@/lib/project-emails/shown"

// Takes the focus once an email was sent, as the button that sent it is gone.
export const EMAIL_STATE_ID = "email-state"

// Orange only where somebody must act.
export function EmailStateChip({ state }: { state: ProjectEmailState }) {
  return (
    <span data-open={state === "not_sent"} className="status-chip w-fit">
      {stateNames[state]}
    </span>
  )
}

// Who it goes to: the name and the organisation over the address.
export function Recipient({
  recipientName,
  organisation,
  recipientEmail,
}: Pick<EmailShown, "recipientName" | "organisation"> & {
  recipientEmail?: string
}) {
  return (
    <>
      {recipientText({ recipientName, organisation })}
      {recipientEmail && <LookUnder>{recipientEmail}</LookUnder>}
    </>
  )
}

export const copiesText = (copies: readonly string[]) =>
  copies.length > 0 ? copies.join("\n") : "None"

// The message at reading size, then the lines the app closes every email with.
export function EmailBody({
  message,
  senderLine,
  replyLine,
}: Pick<EmailShown, "message" | "senderLine"> & { replyLine?: string }) {
  return (
    <div className="look-letter">
      {message.trim() !== "" && (
        <div className="look-letter-body">{message}</div>
      )}
      <p className="pt-5 [overflow-wrap:anywhere] whitespace-pre-line first:pt-0">
        {[senderLine, replyLine].filter(Boolean).join("\n")}
      </p>
    </div>
  )
}

// A draft as the recipient would get it now: a letter that lies on the page.
export function EmailPreview({
  email,
  files = [],
}: {
  email: EmailShown
  files?: readonly { name: string }[]
}) {
  return (
    <LookPart title="Preview">
      <LookPanel step={3}>
        <div className="border-b border-(--look-hair) px-3 py-2">
          <LookDetails>
            <LookDetail label="To">
              <Recipient {...email} />
            </LookDetail>
            <LookDetail label="Copies to">
              {copiesText(email.copies)}
            </LookDetail>
            <LookDetail label="Reply to">{email.replyTo}</LookDetail>
            <LookDetail label="Subject">
              <span className="font-medium">{email.subject || "-"}</span>
            </LookDetail>
            {files.length > 0 && (
              <LookDetail label="PDFs">
                {files.map(({ name }) => name).join("\n")}
              </LookDetail>
            )}
          </LookDetails>
        </div>
        <EmailBody {...email} />
      </LookPanel>
    </LookPart>
  )
}

// What is written and how it is going to look, beside each other where both have room.
export function DraftBoxes({ children }: { children: ReactNode }) {
  return <div className="look-letter-columns">{children}</div>
}
