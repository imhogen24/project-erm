"use client"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { focusFirstOf } from "@/lib/focus"
import { pickKey, type EmailPick } from "@/lib/project-emails/attachments"
import type { AttachableGroup, DraftAttachment } from "@/lib/project-emails/shown"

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
    <TableBox title="PDFs">
      {files.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="No PDFs attached" />
      ) : (
        <DataTable
          label="PDFs"
          columns={[
            "Name",
            "From",
            "State",
            "PDF",
            ...(canEdit ? [""] : []),
          ]}
          widths={widthsOf([
            "long",
            "text",
            "standard",
            "short",
            ...(canEdit ? (["short"] as const) : []),
          ])}
        >
          {files.map((file, index) => {
            const key = pickKey(file)

            return (
              <DataRow key={key}>
                <DataCell label="Name">
                  <Line typed>{file.name}</Line>
                </DataCell>
                <DataCell label="From">
                  <Line>{file.from}</Line>
                </DataCell>
                <DataCell label="State">
                  {file.isMissing ? (
                    <span className="text-sm text-destructive">
                      {file.state}
                    </span>
                  ) : (
                    <Line>{file.state}</Line>
                  )}
                </DataCell>
                <DataCell label="PDF">
                  {file.href && !file.isMissing ? (
                    <a
                      href={file.href}
                      target="_blank"
                      rel="noreferrer"
                      className="whitespace-nowrap underline underline-offset-4"
                    >
                      Open
                    </a>
                  ) : (
                    <Line>-</Line>
                  )}
                </DataCell>
                {canEdit && (
                  <DataCell label="">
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
                  </DataCell>
                )}
              </DataRow>
            )
          })}
        </DataTable>
      )}
      {onChange && (
        <div className="flex flex-col items-start gap-2 border-t border-foreground/20 p-4">
          <AttachPdfsDialog
            attachable={attachable}
            attached={files.map(({ kind, targetId }) => ({ kind, targetId }))}
            onSave={onChange}
          />
          {error && (
            <FieldError role="alert" className="text-sm">
              {error}
            </FieldError>
          )}
        </div>
      )}
    </TableBox>
  )
}
