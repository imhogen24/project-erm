"use client"

import { TrashIcon } from "@phosphor-icons/react"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import { removeButtonId } from "@/lib/groups"
import type { SaveResult } from "@/lib/run-change"

// The bin of a person's row, which asks first.
export function RemoveRow({
  rowId,
  name,
  consequence,
  remove,
  focusAfter,
}: {
  rowId: string
  name: string
  // What removing them does, or does not, change.
  consequence: string
  remove: () => Promise<SaveResult>
  // The id of the button to go on to once this row is gone.
  focusAfter: string
}) {
  return (
    <AskFirst
      trigger={
        <Button
          id={removeButtonId(rowId)}
          variant="ghost"
          size="icon"
          aria-label={`Remove ${name}`}
        >
          <TrashIcon aria-hidden />
        </Button>
      }
      title={`Remove ${name}?`}
      consequence={consequence}
      keep="Keep them"
      button="Remove"
      busyButton="Removing…"
      run={remove}
      focusAfter={focusAfter}
    />
  )
}
