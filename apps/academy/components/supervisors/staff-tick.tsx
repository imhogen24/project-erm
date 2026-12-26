"use client"

import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"

const STAFF_ERROR_ID = "is-on-staff-error"

// A contact's yes that somebody with another email is on the department's staff.
export function StaffTick<Values extends FieldValues>({
  control,
  name,
}: {
  control: Control<Values>
  name: FieldPath<Values>
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <label className="tile-choice items-center p-3 text-sm font-medium text-foreground">
            <Checkbox
              ref={field.ref}
              className="border-foreground/40"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked === true)}
              onBlur={field.onBlur}
              aria-invalid={fieldState.invalid}
              aria-describedby={fieldState.invalid ? STAFF_ERROR_ID : undefined}
            />
            This person is on the department&apos;s staff
          </label>
          {fieldState.error && (
            <FieldError
              id={STAFF_ERROR_ID}
              className="text-sm"
              errors={[fieldState.error]}
            />
          )}
        </Field>
      )}
    />
  )
}
