"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { closeProjectAction } from "@/lib/project-actions"
import { closeFields, type CloseFields } from "@/lib/project-fields"

function CloseForm({
  projectId,
  save,
  onKeep,
}: {
  projectId: string
  save: SaveForm
  onKeep: () => void
}) {
  const { control, formState, handleSubmit, setError } = useForm<CloseFields>({
    resolver: zodResolver(closeFields, undefined, { raw: true }),
    defaultValues: { reason: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => closeProjectAction(projectId, values),
      ({ reason }) => reason?.[0] && setError("reason", { message: reason[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Close project"
      busyButton="Closing…"
      variant="destructive"
      keep={{ label: "Keep it", onKeep }}
      onSubmit={submit}
    >
      <p className="text-sm text-muted-foreground">
        It stays readable and cannot be opened again.
      </p>
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField label="Reason" field={field} error={fieldState.error} />
        )}
      />
    </DialogForm>
  )
}

// The leader's button that closes the project for good.
export function CloseProject({
  projectId,
  title,
}: {
  projectId: string
  title: string
}) {
  return (
    <FormDialog
      title={`Close ${title}?`}
      trigger={<Button variant="outline">Close project</Button>}
    >
      {(save, close) => (
        <CloseForm projectId={projectId} save={save} onKeep={close} />
      )}
    </FormDialog>
  )
}
