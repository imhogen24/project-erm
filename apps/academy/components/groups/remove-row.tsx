"use client"

import { TrashIcon } from "@phosphor-icons/react"
import { useEffect, useRef, useState, useTransition } from "react"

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
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import type { SaveResult } from "@/lib/group-actions"
import { removeButtonId } from "@/lib/groups"

import { NOT_SAVED } from "./form-dialog"

// The bin of a person's row, which asks first. It stays open until they are
// gone, and says so when they could not be removed.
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
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<string>()
  const [removing, startRemoving] = useTransition()
  const leaving = useRef(false)

  // The bin that opened the question goes with its row, so focus moves on from
  // it. After the dialog has let go of it, hence the wait.
  useEffect(
    () => () => {
      if (leaving.current) {
        setTimeout(() => document.getElementById(focusAfter)?.focus())
      }
    },
    [focusAfter]
  )

  function confirm() {
    setMessage(undefined)
    leaving.current = true
    startRemoving(async () => {
      // A lost connection throws.
      const result = await remove().catch((): SaveResult => ({
        status: "refused",
        message: NOT_SAVED,
        errors: {},
      }))

      if (result.status === "saved") {
        setOpen(false)
      } else {
        leaving.current = false
        setMessage(result.message)
      }
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!removing) {
          setOpen(next)
          setMessage(undefined)
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          id={removeButtonId(rowId)}
          variant="ghost"
          size="icon"
          aria-label={`Remove ${name}`}
        >
          <TrashIcon aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>{consequence}</AlertDialogDescription>
        </AlertDialogHeader>
        {message && (
          <FieldError role="alert" className="text-sm">
            {message}
          </FieldError>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removing}>Keep them</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={removing}
            onClick={(event) => {
              event.preventDefault()
              confirm()
            }}
          >
            {removing ? "Removing…" : "Remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
