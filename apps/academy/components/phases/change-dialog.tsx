"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react"
import { Controller, useForm } from "react-hook-form"

import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { ReasonField } from "@/components/projects/reason-field"
import { focusFirstOf } from "@/lib/focus"
import type { rejectChangeFields, RejectChangeFields } from "@/lib/phase-fields"
import type { SaveResult } from "@/lib/run-change"

// What the dialogs about a change to a phase share.

// A dialog that reads the page again when it is closed after a refusal.
export function ChangeDialog({
  title,
  trigger,
  mayBeGone,
  children,
}: {
  title: string
  trigger: ReactNode
  mayBeGone?: () => void
  children: (save: SaveForm) => ReactNode
}) {
  const { saving, onClose } = useReadAgain(mayBeGone)

  return (
    <FormDialog title={title} trigger={trigger} onClose={onClose}>
      {(save) => children(saving(save))}
    </FormDialog>
  )
}

// For a button that is gone once its change is saved: the keyboard then goes on to
// the first of `ids` on the page. Returns what to call when it may be gone.
export function useFocusAfter(ids: readonly string[]) {
  const saved = useRef(false)

  useEffect(
    () => () => {
      if (saved.current) {
        focusFirstOf(ids)
      }
    },
    [ids]
  )

  return () => {
    saved.current = true
  }
}

// Asks for one text, such as why, for something others are told of. `fields` checks it.
export function ReasonForm({
  fields,
  label,
  variant,
  button,
  busyButton,
  run,
  save,
}: {
  fields: typeof rejectChangeFields
  // What the text answers.
  label: string
  variant?: ComponentProps<typeof DialogForm>["variant"]
  button: string
  busyButton: string
  run: (values: RejectChangeFields) => Promise<SaveResult>
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } =
    useForm<RejectChangeFields>({
      resolver: zodResolver(fields, undefined, { raw: true }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => run(values),
      ({ reason }) => reason?.[0] && setError("reason", { message: reason[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={button}
      busyButton={busyButton}
      variant={variant}
      onSubmit={submit}
    >
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField label={label} field={field} error={fieldState.error} />
        )}
      />
    </DialogForm>
  )
}
