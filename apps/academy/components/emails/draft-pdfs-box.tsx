"use client"

import { FilePdfIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import { focusFirstOf } from "@/lib/focus"
import { pickKey, type EmailPick } from "@/lib/project-emails/attachments"
import type {
  AttachableGroup,
  DraftAttachment,
} from "@/lib/project-emails/shown"

import { ATTACH_PDFS_ID, AttachPdfsDialog } from "./attach-pdfs-dialog"

const removeId = (index: number) => `remove-email-pdf-${index}`

// The box PDFs on a draft email: lists attached picks with links to their current PDFs,
// and for writers adds Remove and Attach PDFs. Both change the draft on the screen at
// once, as typing does, and the draft saves itself: the box waits for no answer.
export function DraftPdfsBox({
  files,
  attachable = [],
  error,
  onChange,
}: {
  files: readonly DraftAttachment[]
  attachable?: readonly AttachableGroup[]
  // What the server said when it refused the picks.
  error?: string
  // Provided only when the person may attach and remove PDFs.
  onChange?: (picks: EmailPick[]) => void
}) {
  const canEdit = onChange !== undefined

  function removeAt(index: number) {
    onChange?.(
      files
        .filter((_each, at) => at !== index)
        .map(({ kind, targetId }) => ({ kind, targetId }))
    )

    // Once the row is gone.
    setTimeout(() => {
      focusFirstOf([removeId(index), removeId(index - 1), ATTACH_PDFS_ID])
    })
  }

  return (
    <LookBlock title="PDFs" count={files.length || undefined}>
      {files.length === 0 ? (
        <LookNothing title="No PDFs attached" />
      ) : (
        <LookList
          label="PDFs"
          columns={{
            name: "Name",
            facts: ["From", "State"],
            state: "PDF",
            action: canEdit ? "Remove" : undefined,
          }}
          template={`minmax(9rem, 1fr) minmax(5rem, 0.6fr) max-content max-content${canEdit ? " max-content" : ""}`}
          className="look-list-signs"
        >
          {files.map((file, index) => (
            <LookListRow
              key={pickKey(file)}
              name={
                <LookListName label="Name" lead={<FilePdfIcon />}>
                  <span className="look-list-title">{file.name}</span>
                </LookListName>
              }
              state={
                <LookListState label="PDF">
                  {file.href && !file.isMissing ? (
                    <a
                      href={file.href}
                      target="_blank"
                      rel="noreferrer"
                      className="look-text-link"
                    >
                      Open
                    </a>
                  ) : (
                    "-"
                  )}
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="From">{file.from}</LookListFact>
                  <LookListFact label="State">
                    {file.isMissing ? (
                      <span className="look-ink-wrong">
                        No longer in the project
                      </span>
                    ) : file.state ? (
                      <LookState kind="pdf" is={file.state} />
                    ) : (
                      "-"
                    )}
                  </LookListFact>
                </>
              }
              action={
                canEdit && (
                  <LookListAction label="Remove">
                    <Button
                      id={removeId(index)}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-fit"
                      onClick={() => removeAt(index)}
                    >
                      Remove
                    </Button>
                  </LookListAction>
                )
              }
            />
          ))}
        </LookList>
      )}
      {onChange && (
        <div className="flex flex-col items-start gap-2 px-2 pt-2">
          <AttachPdfsDialog
            attachable={attachable}
            attached={files.map(({ kind, targetId }) => ({ kind, targetId }))}
            onSave={onChange}
          />
          {error && <FieldError role="alert">{error}</FieldError>}
        </div>
      )}
    </LookBlock>
  )
}
