"use client"

import { useState, useTransition } from "react"

import { ActionButton } from "@imhogen/ui/components/sheet-actions"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import { Textarea } from "@imhogen/ui/components/ui/textarea"

type Result = { status: "done" } | { status: "error"; message: string }

type Props = {
  recordId: string
  request: (values: { recordId: string; reason: string }) => Promise<Result>
  // On a tool's own page the button sits with the sheet's other buttons; on
  // the project page it is a small button on the tool's tile.
  inSheet?: boolean
  // The button, the box's label and its send button, when the request is
  // not a change to a locked record, such as the client asking for further
  // revisions on D6.10.
  labels?: { button: string; reason: string; send: string }
}

const changeLabels = {
  button: "Request a change",
  reason: "Reason for the change",
  send: "Send request",
}

// The button on a locked record that opens a box asking why it needs to change.
// An empty reason is refused here without sending anything, and the server
// checks it again.
export function RequestChange({
  recordId,
  request,
  inSheet = false,
  labels = changeLabels,
}: Props) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [message, setMessage] = useState<string>()
  const [pending, startTransition] = useTransition()

  function send() {
    if (reason.trim() === "") {
      setMessage("Enter a reason.")

      return
    }

    setMessage(undefined)
    startTransition(async () => {
      const result = await request({ recordId, reason })

      if (result.status === "error") {
        setMessage(result.message)

        return
      }

      setOpen(false)
      setReason("")
    })
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {inSheet ? (
          <ActionButton variant="secondary">{labels.button}</ActionButton>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="tile-action"
          >
            {labels.button}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4"
      >
        <FieldLabel htmlFor={`reason-${recordId}`} className="text-sm">
          {labels.reason}
        </FieldLabel>
        <Textarea
          id={`reason-${recordId}`}
          value={reason}
          aria-invalid={message ? true : undefined}
          className="min-h-24 bg-background text-base md:text-base"
          onChange={(event) => setReason(event.target.value)}
        />
        {message && <FieldError role="alert">{message}</FieldError>}
        <div className="flex gap-2">
          <Button type="button" disabled={pending} onClick={send}>
            {labels.send}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
