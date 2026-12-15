"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { firstWordOf } from "@/lib/emphasis"
import { cn } from "@/lib/utils"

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
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  required?: boolean
}

// A text cell of a table: one line of its text, cut off with "…", in the
// field look. Pressing it opens a pop-up with a large text box, so the row
// stays one line tall however much is typed. Done keeps the text; Cancel,
// Escape or a click outside drops it. A locked record shows the text itself.
export function TextCell({
  id,
  value,
  onChange,
  label,
  row,
  placeholder,
  firstWordBold = false,
  disabled = false,
  invalid = false,
  describedBy,
  required = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)

  const shown = firstWordBold ? <BoldFirst text={value} /> : value

  if (disabled) {
    return (
      <p id={id} className="text-base [overflow-wrap:anywhere]">
        {shown}
      </p>
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {/* The trigger, so closing the pop-up puts focus back on the cell. */}
      <DialogTrigger asChild>
        <button
          type="button"
          id={id}
          aria-describedby={describedBy}
          onClick={() => setDraft(value)}
          className={cn(
            "text-cell flex h-12 w-full min-w-0 items-center rounded-[var(--radius-control)] border border-input px-3 text-left text-base transition-colors outline-none hover:border-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
            invalid && "border-destructive"
          )}
        >
          {value === "" ? (
            <span className="truncate text-muted-foreground">
              {placeholder ?? ""}
            </span>
          ) : (
            <span className="truncate">{shown}</span>
          )}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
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
              onChange(draft)
              setOpen(false)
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
          <Button
            type="button"
            onClick={() => {
              onChange(draft)
              setOpen(false)
            }}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function BoldFirst({ text }: { text: string }) {
  const { first, rest } = firstWordOf(text)

  return (
    <>
      <strong className="font-semibold">{first}</strong>
      {rest}
    </>
  )
}
