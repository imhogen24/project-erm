"use client"

import { useForm } from "react-hook-form"

import { DialogForm, type SaveForm } from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"

// A question that its title asks in full: only the button that says yes.
export function YesForm({
  button,
  busyButton,
  run,
  save,
}: {
  button: string
  busyButton: string
  run: () => Promise<SaveResult>
  save: SaveForm
}) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={button}
      busyButton={busyButton}
      onSubmit={handleSubmit(() => save(run, () => undefined))}
    />
  )
}
