import type { ReactNode } from "react"

import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Line } from "@/components/table-line"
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
      <Line typed>{recipientText({ recipientName, organisation })}</Line>
      {recipientEmail && (
        <Line quiet typed>
          {recipientEmail}
        </Line>
      )}
    </>
  )
}

export function Copies({ copies }: { copies: readonly string[] }) {
  return <Line typed>{copies.length > 0 ? copies.join("\n") : "None"}</Line>
}

// The message at reading size, then the lines the app closes every email with.
export function EmailBody({
  message,
  senderLine,
  replyLine,
}: Pick<EmailShown, "message" | "senderLine"> & { replyLine?: string }) {
  return (
    <div className="flex max-w-[68ch] flex-col gap-6 p-4 text-base leading-7 [overflow-wrap:anywhere] whitespace-pre-line text-foreground">
      {message.trim() !== "" && <div>{message}</div>}
      <p className="text-sm leading-6 text-muted-foreground">
        {[senderLine, replyLine].filter(Boolean).join("\n")}
      </p>
    </div>
  )
}

// A draft as the recipient would get it now.
export function EmailPreview({
  email,
  files = [],
}: {
  email: EmailShown
  files?: readonly { name: string }[]
}) {
  return (
    <TableBox title="Preview">
      <FieldGrid>
        <FieldItem label="To">
          <Recipient {...email} />
        </FieldItem>
        <FieldItem label="Copies to">
          <Copies copies={email.copies} />
        </FieldItem>
        <FieldItem label="Reply to">
          <Line typed>{email.replyTo}</Line>
        </FieldItem>
        <FieldItem label="Subject">
          <Line typed>{email.subject || "-"}</Line>
        </FieldItem>
        {files.length > 0 && (
          <FieldItem label="PDFs" wide>
            <Line typed>{files.map(({ name }) => name).join("\n")}</Line>
          </FieldItem>
        )}
      </FieldGrid>
      <div className="border-t border-foreground/20">
        <EmailBody {...email} />
      </div>
    </TableBox>
  )
}

// The two boxes of a draft, beside each other where both have room.
export function DraftBoxes({ children }: { children: ReactNode }) {
  return (
    <div className="grid items-start gap-6 @4xl:grid-cols-2">{children}</div>
  )
}
