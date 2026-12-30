import { FilePdfIcon } from "@phosphor-icons/react/ssr"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookList,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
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
      <div className="look-overview">
        <DraftBoxes>
          <div className="look-page">
            <LookBlock title="Email">
              <LookDetails>
                {emailFieldNames.map((name) => (
                  <LookDetail
                    key={name}
                    label={emailLabels[name]}
                    isWide={name === "message"}
                  >
                    <span className="whitespace-pre-line">
                      {values[name].trim() || "-"}
                    </span>
                  </LookDetail>
                ))}
              </LookDetails>
            </LookBlock>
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
          <div className="look-page">
            <LookBlock title="Message">
              <LookPanel step={3}>
                <EmailBody {...email} />
              </LookPanel>
            </LookBlock>
            {files.length > 0 && (
              <LookBlock title="PDFs" count={files.length}>
                <LookList
                  label="PDFs"
                  columns={{ name: "Name", state: "PDF" }}
                  template="minmax(0, 1fr) max-content"
                  className="look-list-signs"
                >
                  {files.map((file) => (
                    <LookListRow
                      key={file.place}
                      name={
                        <LookListName label="Name" lead={<FilePdfIcon />}>
                          <span className="look-list-title">
                            {file.fileName}
                          </span>
                        </LookListName>
                      }
                      state={
                        <LookListState label="PDF">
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
                        </LookListState>
                      }
                    />
                  ))}
                </LookList>
              </LookBlock>
            )}
          </div>
          <LookBlock title="Details" className="look-facts-first">
            <LookDetails>
              <LookDetail label="To">
                <Recipient {...email} />
              </LookDetail>
              {copies && (
                <LookDetail label="Copies to">
                  <Copies copies={copies} />
                </LookDetail>
              )}
              {replyTo && <LookDetail label="Reply to">{replyTo}</LookDetail>}
              <LookDetail label="Sent by">{sentBy}</LookDetail>
              <LookDetail label="Sent">
                {sentAt ? `${momentText(sentAt)} UTC` : "-"}
              </LookDetail>
            </LookDetails>
          </LookBlock>
        </div>
      </div>
    </PageSheet>
  )
}
