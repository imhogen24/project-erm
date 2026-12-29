import { BackLink } from "@imhogen/ui/components/back-link"
import { InvoiceFile } from "@imhogen/ui/components/invoice-file"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Line } from "@/components/table-line"
import {
  composedOf,
  emailFieldNames,
  emailLabels,
  emailMessages,
  momentText,
  subjectText,
} from "@/lib/project-emails/rules"
import { emailFilePath, emailsPath } from "@/lib/project-paths"
import type { DraftEmail, FrozenEmail } from "@/lib/project-emails/shown"

import { CopyToDraft } from "./copy-to-draft"
import { DraftPdfsBox } from "./draft-pdfs-box"
import { DeleteDraft } from "./email-draft"
import {
  Copies,
  DraftBoxes,
  EMAIL_STATE_ID,
  EmailBody,
  EmailPreview,
  EmailStateChip,
  Recipient,
} from "./email-parts"
import { TryAgain } from "./try-again"

// A draft for someone who only reads it: what was typed as text, beside its preview.
export function DraftView({
  projectId,
  email: { id, values, facts, files, may },
}: {
  projectId: string
  email: DraftEmail
}) {
  return (
    <PageSheet
      above={<BackLink href={emailsPath(projectId)}>Emails</BackLink>}
      title={subjectText(values.subject)}
      below={<EmailStateChip state="draft" />}
    >
      <div className="@container relative flex flex-col gap-6">
        <DraftBoxes>
          <div className="flex min-w-0 flex-col gap-6">
            <TableBox title="Email">
              <div className="flex flex-col gap-5 p-4">
                {emailFieldNames.map((name) => (
                  <FieldItem key={name} label={emailLabels[name]}>
                    <Line typed>{values[name].trim() || "-"}</Line>
                  </FieldItem>
                ))}
              </div>
            </TableBox>
            <DraftPdfsBox files={files} />
          </div>
          <EmailPreview email={composedOf(values, facts)} files={files} />
        </DraftBoxes>
        {may.delete && (
          <div className="border-t border-foreground/20 pt-6">
            <DeleteDraft projectId={projectId} emailId={id} />
          </div>
        )}
      </div>
    </PageSheet>
  )
}

// An email that was sent, is on its way or was not sent. Nobody can change it. Who may
// not read the addresses was not sent them, and has no field for them.
export function FrozenView({
  projectId,
  email,
}: {
  projectId: string
  email: FrozenEmail
}) {
  const { id, state, copies, replyTo, sentBy, sentAt, files } = email

  return (
    <PageSheet
      above={<BackLink href={emailsPath(projectId)}>Emails</BackLink>}
      title={email.subject}
      below={
        <span id={EMAIL_STATE_ID} tabIndex={-1} className="w-fit outline-none">
          <EmailStateChip state={state} />
        </span>
      }
      actions={
        email.mayCopy && <CopyToDraft projectId={projectId} emailId={id} />
      }
    >
      <div className="@container relative flex flex-col gap-6">
        {state === "not_sent" && (
          <div className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
            <p className="font-medium">{emailMessages.notSent}</p>
            {email.mayTryAgain && (
              <TryAgain projectId={projectId} emailId={id} />
            )}
          </div>
        )}
        <TableBox title="Details">
          <FieldGrid>
            <FieldItem label="To">
              <Recipient {...email} />
            </FieldItem>
            {copies && (
              <FieldItem label="Copies to">
                <Copies copies={copies} />
              </FieldItem>
            )}
            {replyTo && (
              <FieldItem label="Reply to">
                <Line typed>{replyTo}</Line>
              </FieldItem>
            )}
            <FieldItem label="Sent by">
              <Line typed>{sentBy}</Line>
            </FieldItem>
            <FieldItem label="Sent">
              <Line>{sentAt ? `${momentText(sentAt)} UTC` : "-"}</Line>
            </FieldItem>
          </FieldGrid>
        </TableBox>
        <TableBox title="Message">
          <EmailBody {...email} />
        </TableBox>
        {files.length > 0 && (
          <TableBox title="PDFs">
            <div className="divide-y divide-foreground/20">
              {files.map((file) => (
                <InvoiceFile
                  key={file.place}
                  inBox
                  label={file.fileName}
                  fileName={file.fileName}
                  href={emailFilePath(id, file.place)}
                  downloadHref={emailFilePath(id, file.place, true)}
                />
              ))}
            </div>
          </TableBox>
        )}
      </div>
    </PageSheet>
  )
}
