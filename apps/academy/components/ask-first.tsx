"use client"

import { useRouter } from "next/navigation"
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@imhogen/ui/components/ui/alert-dialog"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"

// A button that asks before it does something. The question stays open until it
// is done, and says so when it could not be.
export function AskFirst({
  trigger,
  title,
  consequence,
  keep,
  button,
  busyButton,
  run,
  focusAfter,
  readAgain = false,
  variant = "destructive",
  onRefusedClose,
  before,
}: {
  trigger: ReactNode
  title: string
  // What it does, or does not, change. Left out when the title says it all.
  consequence?: string
  // The way out, such as "Keep them".
  keep: string
  button: string
  busyButton: string
  run: () => Promise<SaveResult>
  // The id of the button to go on to when the one that asked goes with its row.
  focusAfter?: string
  // Whether a refusal may mean the page is out of date, so that closing the
  // question reads it again.
  readAgain?: boolean
  // Left out, the button takes something away.
  variant?: ComponentProps<typeof AlertDialogAction>["variant"]
  // Called once a question that was refused is closed. It may give the focus to what is
  // wrong, and then answers true.
  onRefusedClose?: () => boolean
  // What must be done before it asks, such as saving what was typed. False leaves the
  // question closed.
  before?: () => Promise<boolean>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<string>()
  const [running, setRunning] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const leaving = useRef(false)
  const wasRefused = useRef(false)

  // After the dialog has let go of the focus, hence the wait.
  useEffect(
    () => () => {
      if (leaving.current && focusAfter) {
        setTimeout(() => document.getElementById(focusAfter)?.focus())
      }
    },
    [focusAfter]
  )

  async function confirm() {
    setMessage(undefined)
    wasRefused.current = false
    setRunning(true)
    leaving.current = true

    // A lost connection throws.
    const result = await run().catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    if (result.status === "saved" && result.path) {
      // Never with a refresh: it stops the navigation (lib/run-change.ts).
      router.replace(result.path)

      return
    }

    setRunning(false)

    if (result.status === "saved") {
      setOpen(false)
    } else {
      leaving.current = false
      wasRefused.current = true
      setMessage(result.message ?? NOT_SAVED)
    }
  }

  async function prepare(first: () => Promise<boolean>) {
    setPreparing(true)

    const isReady = await first().catch(() => false)

    setPreparing(false)

    if (isReady) {
      setMessage(undefined)
      setOpen(true)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next && before) {
          if (!preparing) {
            void prepare(before)
          }
        } else if (!running) {
          if (!next && message && readAgain) {
            router.refresh()
          }

          setOpen(next)
          setMessage(undefined)
        }
      }}
    >
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent
        className="[overflow-wrap:anywhere]"
        {...(consequence === undefined && { "aria-describedby": undefined })}
        onCloseAutoFocus={(event) => {
          if (wasRefused.current && onRefusedClose?.()) {
            event.preventDefault()
          }

          wasRefused.current = false
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {consequence !== undefined && (
            <AlertDialogDescription>{consequence}</AlertDialogDescription>
          )}
        </AlertDialogHeader>
        {message && (
          <FieldError role="alert" className="text-sm">
            {message}
          </FieldError>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={running}>{keep}</AlertDialogCancel>
          <AlertDialogAction
            variant={variant}
            disabled={running}
            onClick={(event) => {
              event.preventDefault()
              void confirm()
            }}
          >
            {running ? busyButton : button}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
