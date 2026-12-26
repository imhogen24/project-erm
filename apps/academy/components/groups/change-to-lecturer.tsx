"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { makeLecturerAction } from "@/lib/group-actions"
import { lecturerFields, type LecturerFields } from "@/lib/supervisor-fields"

import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "./form-dialog"

function LecturerForm({ save }: { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<LecturerFields>({
      resolver: zodResolver(lecturerFields, undefined, { raw: true }),
      defaultValues: { email: "", reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => makeLecturerAction(values),
      (errors) => {
        for (const field of lecturerFields.keyof().options) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Change to lecturer"
      busyButton="Changing…"
      onSubmit={submit}
    >
      <Controller
        name="email"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Email" error={fieldState.error}>
            {(props) => (
              <Input
                {...field}
                {...props}
                type="email"
                autoComplete="off"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Why" error={fieldState.error}>
            {(props) => (
              <Textarea
                {...field}
                {...props}
                className="min-h-24 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

// Corrects an account that was set up as a student by mistake.
export function ChangeToLecturer() {
  return (
    <FormDialog
      title="Change to lecturer"
      saved="The account is a lecturer's now."
      trigger={<Button variant="outline">Change to lecturer</Button>}
    >
      {(save) => <LecturerForm save={save} />}
    </FormDialog>
  )
}
