"use client"

import { useRef, useState, type KeyboardEvent } from "react"

import {
  controlClass,
  FirstWordInput,
} from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@imhogen/ui/components/ui/dialog"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { cn } from "@imhogen/ui/lib/utils"

type Props = {
  id: string
  value: string
  onChange: (value: string) => void
  // The column, the pop-up's title, such as "Activity Description".
  label: string
  // The row it belongs to, under the title, such as "Material Sourcing".
  row: string
  placeholder?: string
  firstWordBold?: boolean
  invalid?: boolean
  describedBy?: string
  required?: boolean
}

// A text cell of a table the person writes in: one line of its text, cut off
// with "…". Clicking it, or Enter in it, opens a pop-up with a large text box,
// so the row stays one line tall however much is written. Done keeps the
// text; Cancel, Escape or a click outside drops it. It stays a text box, so
// a keyboard can also type straight into it. A locked record does not use
// it: its cells read as text (FieldControl).
export function TextCell({
  id,
  value,
  onChange,
  label,
  row,
  placeholder,
  firstWordBold = false,
  invalid = false,
  describedBy,
  required = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const cell = useRef<HTMLInputElement>(null)

  function openPopUp() {
    setDraft(value)
    setOpen(true)
  }

  function keep() {
    onChange(draft)
    setOpen(false)
  }

  const shared = {
    ref: cell,
    id,
    placeholder,
    "aria-required": required || undefined,
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy,
    onClick: openPopUp,
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault()
        openPopUp()
      }
    },
    className: cn(controlClass, "text-ellipsis"),
  }

  return (
    <>
      {firstWordBold ? (
        <FirstWordInput
          {...shared}
          value={value}
          onChange={(next) => onChange(String(next ?? ""))}
        />
      ) : (
        <Input
          {...shared}
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="sm:max-w-xl"
          // Back to the cell once the pop-up closes, however it closes.
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            cell.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-base">{label}</DialogTitle>
            <DialogDescription>{row}</DialogDescription>
          </DialogHeader>
          <Textarea
            autoFocus
            aria-label={`${label}, ${row}`}
            aria-required={required || undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                keep()
              }
            }}
            className="min-h-48 text-base md:text-base"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="button" onClick={keep}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
