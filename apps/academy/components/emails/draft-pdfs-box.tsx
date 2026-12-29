"use client"

import { useState } from "react"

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
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import { focusFirstOf } from "@/lib/focus"
import { pickKey, type EmailPick } from "@/lib/project-emails/attachments"
import type { AttachableGroup, DraftAttachment } from "@/lib/project-emails/shown"

import { ATTACH_PDFS_ID, AttachPdfsDialog } from "./attach-pdfs-dialog"

type SavePicksResult =
  | { status: "done" }
  | { status: "outdated"; message: string }
  | { status: "error"; message: string }

const removeId = (index: number) => `remove-email-pdf-${index}`

// The box PDFs on a draft email: lists attached picks with links to their current PDFs,
// and for writers adds Remove and Attach PDFs.
export function DraftPdfsBox({
  files,
  attachable = [],
  onSavePicks,
}: {
  files: readonly DraftAttachment[]
  attachable?: readonly AttachableGroup[]
  // Provided only when the person may attach and remove PDFs.
  onSavePicks?: (picks: EmailPick[]) => Promise<SavePicksResult>
}) {
  const canEdit = onSavePicks !== undefined
  const [removingKey, setRemovingKey] = useState<string>()
  const [error, setError] = useState<string>()

  async function removeAt(index: number) {
    if (!onSavePicks || removingKey !== undefined) {
      return
    }

    const target = files[index]

    if (!target) {
      return
    }

    setRemovingKey(pickKey(target))
    setError(undefined)

    const remaining: EmailPick[] = files
      .filter((_each, at) => at !== index)
      .map(({ kind, targetId }) => ({ kind, targetId }))

    const result = await onSavePicks(remaining).catch(
      (): SavePicksResult => ({ status: "error", message: NOT_SAVED })
    )

    setRemovingKey(undefined)

    if (result.status === "error") {
      setError(result.message)

      return
    }

    if (result.status === "done") {
      // Wait for React to commit the removed row before moving focus.
      setTimeout(() => {
        focusFirstOf([
          removeId(index),
          removeId(index - 1),
          ATTACH_PDFS_ID,
        ])
      })
    }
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
                      disabled={removingKey !== undefined}
                      onClick={() => void removeAt(index)}
                    >
                      {removingKey === key ? "Removing…" : "Remove"}
                    </Button>
                  </DataCell>
                )}
              </DataRow>
            )
          })}
        </DataTable>
      )}
      {canEdit && (
        <div className="flex flex-col items-start gap-2 border-t border-foreground/20 p-4">
          <AttachPdfsDialog
            attachable={attachable}
            attached={files.map(({ kind, targetId }) => ({ kind, targetId }))}
            disabled={removingKey !== undefined}
            onSave={async (picks) => {
              setError(undefined)

              return onSavePicks(picks)
            }}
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
