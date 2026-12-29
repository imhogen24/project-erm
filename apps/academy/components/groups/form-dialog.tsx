"use client"

import { usePathname, useRouter } from "next/navigation"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"

import { LeaveQuestion } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"
import type { Refusal } from "@/lib/refusal"
import type { SaveResult } from "@/lib/run-change"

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
// was added always shows. `asksBeforeClosing` is for a form with long texts: closing it
// with something typed that is not saved asks first.
export function FormDialog({
  trigger,
  title,
  description,
  saved,
  addsToSearched = false,
  isWide = false,
  startsOpen = false,
  asksBeforeClosing = false,
  focusOnceSaved,
  onClose,
  children,
}: {
  trigger: ReactNode
  title: string
  description?: string
  saved?: string
  addsToSearched?: boolean
  // For a form with rows of several fields.
  isWide?: boolean
  // For a page whose address asks for the form.
  startsOpen?: boolean
  // The form then says whether it has changes, with the third thing it is given.
  asksBeforeClosing?: boolean
  // The ID of what takes the focus once it is saved, in place of the button.
  focusOnceSaved?: string
  // When the person closes it, not when it closes once it is saved.
  onClose?: () => void
  // The form (DialogForm), given what saves it and closes the dialog, and what
  // only closes it.
  children: (
    save: SaveForm,
    close: () => void,
    tellChanges: (hasChanges: boolean) => void
  ) => ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(startsOpen)
  const [saving, setSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [message, setMessage] = useState<string>()
  // Closed because it was saved, not by the person.
  const [goesOn, setGoesOn] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)
  // The last thing in the dialog that had the focus.
  const lastFocused = useRef<Element>(null)

  function change(next: boolean) {
    setOpen(next)
    setMessage(undefined)

    setGoesOn(false)

    if (next) {
      setIsSaved(false)
    } else {
      onClose?.()
    }
  }

  const save: SaveForm = async (run, showErrors) => {
    setSaving(true)

    // A lost connection throws.
    const result = await run().catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    // Stays open, and its button off, while the next page opens.
    if (result.status === "saved" && result.path) {
      // Never with a refresh: it stops the navigation (lib/run-change.ts).
      router.replace(result.path)

      return
    }

    setSaving(false)

    if (result.status === "saved") {
      if (addsToSearched && window.location.search !== "") {
        router.replace(pathname, { scroll: false })
      }

      if (saved === undefined) {
        // Drawn before it closes, as closing asks it where the focus goes.
        flushSync(() => setGoesOn(true))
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
        if (saving) {
          return
        }

        if (!next && asksBeforeClosing && hasChanges) {
          setIsAsking(true)
        } else {
          change(next)
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        {...(description === undefined
          ? { "aria-describedby": undefined }
          : {})}
        // The last refusal goes as soon as an answer is typed or the form is sent
        // again, also when its own checks stop it before it is saved. Not while
        // capturing input: that draws the field again before it has what was typed.
        onInput={() => setMessage(undefined)}
        onSubmitCapture={() => setMessage(undefined)}
        onFocusCapture={({ currentTarget, target }) => {
          // The question and an open pick list are drawn outside it.
          if (currentTarget !== target && currentTarget.contains(target)) {
            lastFocused.current = target
          }
        }}
        onCloseAutoFocus={(event) => {
          const next =
            goesOn && focusOnceSaved !== undefined
              ? document.getElementById(focusOnceSaved)
              : null

          if (next) {
            event.preventDefault()
            next.focus()
          }
        }}
        className={cn(
          "max-h-[calc(100svh-2rem)] overflow-y-auto",
          isWide && "sm:max-w-2xl"
        )}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {isSaved ? (
          <p role="status" className="note-panel text-sm">
            {saved}
          </p>
        ) : (
          children(save, () => setOpen(false), setHasChanges)
        )}
        {message && (
          <FieldError role="alert" className="order-1 text-sm">
            {message}
          </FieldError>
        )}
        {asksBeforeClosing && (
          <LeaveQuestion
            open={isAsking}
            returnTo={() => lastFocused.current}
            onStay={() => setIsAsking(false)}
            onLeave={() => {
              setIsAsking(false)
              change(false)
            }}
          />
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
  variant,
  isOff = false,
  keep,
  onSubmit,
  children,
}: {
  busy: boolean
  button: string
  busyButton: string
  variant?: ComponentProps<typeof Button>["variant"]
  // While there is nothing to send, which the form shows.
  isOff?: boolean
  // The way out of a question, such as "Keep it", beside the button.
  keep?: { label: string; onKeep: () => void }
  onSubmit: () => void
  // Left out of a dialog that only asks for a yes.
  children?: ReactNode
}) {
  const id = useId()
  const submit = useRef<HTMLButtonElement>(null)
  const wasBusy = useRef(false)

  // A button that is turned off loses the focus. When the form stays open, the keyboard
  // goes on from the button, unless the form moved it to a field to correct.
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) {
      submit.current?.focus()
    }

    wasBusy.current = busy
  }, [busy])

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
        {children && <FieldGroup>{children}</FieldGroup>}
      </form>
      <DialogFooter className="order-2">
        {keep && (
          <Button variant="outline" disabled={busy} onClick={keep.onKeep}>
            {keep.label}
          </Button>
        )}
        <Button
          ref={submit}
          type="submit"
          form={id}
          variant={variant}
          disabled={busy || isOff}
        >
          {busy ? busyButton : button}
        </Button>
      </DialogFooter>
    </>
  )
}

// One field: its label, its control, and what is wrong with it.
export function DialogField({
  label,
  required = false,
  error,
  hint,
  children,
}: {
  label: ReactNode
  // Said to a screen reader. Left out for a field that may stay empty.
  required?: boolean
  error?: { message?: string }
  // Something to know before answering, such as why an option is off.
  hint?: string
  children: (control: {
    id: string
    "aria-required": true | undefined
    "aria-invalid": boolean
    "aria-describedby": string | undefined
  }) => ReactNode
}) {
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`

  const describedBy = [error && errorId, hint && hintId]
    .filter((each) => each !== undefined)
    .join(" ")

  return (
    <Field data-invalid={error !== undefined}>
      <FieldLabel htmlFor={id} className="text-sm">
        {label}
      </FieldLabel>
      {children({
        id,
        "aria-required": required || undefined,
        "aria-invalid": error !== undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && <FieldDescription id={hintId}>{hint}</FieldDescription>}
      {error && (
        <FieldError id={errorId} className="text-sm" errors={[error]} />
      )}
    </Field>
  )
}
