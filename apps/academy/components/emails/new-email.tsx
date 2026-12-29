"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm } from "react-hook-form"

import { SearchSelect } from "@imhogen/ui/components/search-select"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { createEmailAction } from "@/lib/project-email-actions"
import { newEmailFields } from "@/lib/project-emails/rules"
import { templateOptions } from "@/lib/project-emails/templates"

function NewEmailForm({
  projectId,
  save,
}: {
  projectId: string
  save: SaveForm
}) {
  // One for each time the dialog opens, so pressing Create twice makes one email.
  const [dialogId] = useState(() => crypto.randomUUID())

  const { control, formState, handleSubmit, setError } = useForm<{
    template: string
  }>({
    resolver: zodResolver(newEmailFields, undefined, { raw: true }),
    defaultValues: { template: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => createEmailAction(projectId, dialogId, values),
      (errors) => {
        const message = errors.template?.[0]

        if (message) {
          setError("template", { message })
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Create"
      busyButton="Creating…"
      onSubmit={submit}
    >
      <Controller
        name="template"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Template" error={fieldState.error}>
            {(props) => (
              <SearchSelect
                {...field}
                id={props.id}
                options={templateOptions}
                searchLabel="Search templates"
                mayType={false}
                required={props["aria-required"]}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

export function NewEmail({ projectId }: { projectId: string }) {
  return (
    <FormDialog title="New email" trigger={<Button>New email</Button>}>
      {(save) => <NewEmailForm projectId={projectId} save={save} />}
    </FormDialog>
  )
}
