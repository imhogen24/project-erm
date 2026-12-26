"use client"

import { usePathname, useRouter } from "next/navigation"
import { useId, useState, type ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import type { SaveResult } from "@/lib/group-actions"
import type { Refusal } from "@/lib/refusal"

export const NOT_SAVED = "It was not saved. Try again."

export type SaveForm = (
  save: () => Promise<SaveResult>,
  // Shows what was wrong with each field.
  showErrors: (errors: Refusal["errors"]) => void
) => Promise<void>

// A button that opens a form in a dialog. The form starts afresh each time it
// opens. It stays open while it is saved, and shows a refusal in place. Once
// saved it closes, or says `saved` in place of the form when nothing on the
// page behind it shows the change. `addsToSearched` is for a form that adds to
// the list the page's search narrows: once saved, the search is cleared, so what
// was added always shows.
export function FormDialog({
  trigger,
  title,
  saved,
  addsToSearched = false,
  children,
}: {
  trigger: ReactNode
  title: string
  saved?: string
  addsToSearched?: boolean
  // The form (DialogForm), given what saves it and closes the dialog.
  children: (save: SaveForm) => ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [message, setMessage] = useState<string>()

  const save: SaveForm = async (run, showErrors) => {
    setSaving(true)

    // A lost connection throws.
    const result = await run().catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    setSaving(false)

    if (result.status === "saved") {
      if (addsToSearched && window.location.search !== "") {
        router.replace(pathname, { scroll: false })
      }

      if (saved === undefined) {
        setOpen(false)
      } else {
        setIsSaved(true)
      }

      return
    }

    setMessage(result.message)
    showErrors(result.errors)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) {
          setOpen(next)
          setMessage(undefined)

          if (next) {
            setIsSaved(false)
          }
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        // The last refusal goes as soon as the form is sent again, also when
        // its own checks stop it before it is saved.
        onSubmitCapture={() => setMessage(undefined)}
        className="max-h-[calc(100svh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {isSaved ? (
          <p role="status" className="note-panel text-sm">
            {saved}
          </p>
        ) : (
          children(save)
        )}
        {message && (
          <FieldError role="alert" className="order-1 text-sm">
            {message}
          </FieldError>
        )}
      </DialogContent>
    </Dialog>
  )
}

// The fields and the button that sends them. The dialog puts a refusal between
// the two.
export function DialogForm({
  busy,
  button,
  busyButton,
  onSubmit,
  children,
}: {
  busy: boolean
  button: string
  busyButton: string
  onSubmit: () => void
  children: ReactNode
}) {
  const id = useId()

  return (
    <>
      <form
        id={id}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <FieldGroup>{children}</FieldGroup>
      </form>
      <DialogFooter className="order-2">
        <Button type="submit" form={id} disabled={busy}>
          {busy ? busyButton : button}
        </Button>
      </DialogFooter>
    </>
  )
}

// One field: its label, its control, and what is wrong with it.
export function DialogField({
  label,
  error,
  children,
}: {
  label: ReactNode
  error?: { message?: string }
  children: (control: {
    id: string
    "aria-invalid": boolean
    "aria-describedby": string | undefined
  }) => ReactNode
}) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor={id} className="text-sm">
        {label}
      </FieldLabel>
      {children({
        id,
        "aria-invalid": error !== undefined,
        "aria-describedby": error ? errorId : undefined,
      })}
      {error && (
        <FieldError id={errorId} className="text-sm" errors={[error]} />
      )}
    </Field>
  )
}
