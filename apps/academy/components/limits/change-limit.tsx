"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { changeLimitAction } from "@/lib/phase-actions"
import {
  isLimitKey,
  limitFieldsOf,
  limitOf,
  type LimitFields,
} from "@/lib/project-limits"

type Props = {
  projectId: string
  limit: string
  // As it is typed, empty while it is not set.
  value: string
  unit?: string
}

function LimitForm({
  projectId,
  limit,
  value: startsAs,
  unit,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } = useForm<LimitFields>({
    resolver: zodResolver(
      // Its range, if it has one.
      limitFieldsOf(isLimitKey(limit) ? limitOf(limit) : {}),
      undefined,
      { raw: true }
    ),
    defaultValues: { value: startsAs, reason: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => changeLimitAction(projectId, limit, values),
      ({ value, reason }) => {
        if (value?.[0]) {
          setError("value", { message: value[0] })
        }

        if (reason?.[0]) {
          setError("reason", { message: reason[0] })
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <Controller
        name="value"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label={unit ? `Value (${unit})` : "Value"}
            error={fieldState.error}
          >
            {(props) => (
              <Input
                {...field}
                {...props}
                inputMode="decimal"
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
          <ReasonField label="Why" field={field} error={fieldState.error} />
        )}
      />
    </DialogForm>
  )
}

// The supervisor's button in a limit's row.
export function ChangeLimit({ name, ...props }: Props & { name: string }) {
  return (
    <FormDialog
      title={`Change ${name.toLowerCase()}`}
      trigger={
        <Button variant="secondary" aria-label={`Change ${name.toLowerCase()}`}>
          Change
        </Button>
      }
    >
      {(save) => <LimitForm {...props} save={save} />}
    </FormDialog>
  )
}
