import { FilePdfIcon } from "@phosphor-icons/react/ssr"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookEntry,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
import { LookPart } from "@/components/look/part"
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
  copiesText,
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
      <div className="look-overview">
        <DraftBoxes>
          <div className="look-parts">
            <LookPart title="Email">
              <LookDetails>
                {emailFieldNames.map((name) => (
                  <LookDetail key={name} label={emailLabels[name]}>
                    {values[name].trim() || "-"}
                  </LookDetail>
                ))}
              </LookDetails>
            </LookPart>
            <DraftPdfsBox files={files} />
          </div>
          <EmailPreview email={composedOf(values, facts)} files={files} />
        </DraftBoxes>
        {may.delete && (
          <div>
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
      <div className="look-overview">
        {state === "not_sent" && (
          <div
            data-tone="error"
            className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm"
          >
            <p className="font-medium">{emailMessages.notSent}</p>
            {email.mayTryAgain && (
              <TryAgain projectId={projectId} emailId={id} />
            )}
          </div>
        )}
        <div className="look-columns">
          <div className="look-parts">
            <LookPart title="Message">
              <LookPanel step={3}>
                <EmailBody {...email} />
              </LookPanel>
            </LookPart>
            {files.length > 0 && (
              <LookPart title="PDFs" count={files.length}>
                <LookList
                  label="PDFs"
                  columns={["Name", "PDF"]}
                  widths="minmax(0, 1fr) max-content"
                >
                  {files.map((file) => (
                    <LookEntry key={file.place}>
                      <LookEntryName sign={<FilePdfIcon aria-hidden />}>
                        {file.fileName}
                      </LookEntryName>
                      <LookEntryState>
                        <span className="flex gap-4">
                          <a
                            href={emailFilePath(id, file.place)}
                            target="_blank"
                            rel="noreferrer"
                            className="look-text-link"
                          >
                            View
                          </a>
                          <a
                            href={emailFilePath(id, file.place, true)}
                            download={file.fileName}
                            className="look-text-link"
                          >
                            Download
                          </a>
                        </span>
                      </LookEntryState>
                    </LookEntry>
                  ))}
                </LookList>
              </LookPart>
            )}
          </div>
          <LookPart title="Details" className="look-facts-first">
            <LookDetails>
              <LookDetail label="To">
                <Recipient {...email} />
              </LookDetail>
              {copies && (
                <LookDetail label="Copies to">{copiesText(copies)}</LookDetail>
              )}
              {replyTo && <LookDetail label="Reply to">{replyTo}</LookDetail>}
              <LookDetail label="Sent by">{sentBy}</LookDetail>
              <LookDetail label="Sent">
                {sentAt ? `${momentText(sentAt)} UTC` : "-"}
              </LookDetail>
            </LookDetails>
          </LookPart>
        </div>
      </div>
    </PageSheet>
  )
}
