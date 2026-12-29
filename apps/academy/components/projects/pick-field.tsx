"use client"

import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

import { OptionRow } from "@imhogen/ui/components/option-row"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { DialogField } from "@/components/groups/form-dialog"
import { givenReasons, replacementReasonNames } from "@/lib/replacement-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

export type PickOption = {
  value: string
  label: string
  // Said beside one that cannot be picked yet.
  waitsFor?: string
}

// A pick from a list in a dialog's form.
export function PickField<Values extends FieldValues>({
  control,
  name,
  label,
  hint,
  options,
  onPicked,
}: {
  control: Control<Values>
  name: FieldPath<Values>
  label: string
  hint?: string
  options: PickOption[]
  // For another field that follows the pick.
  onPicked?: (value: string) => void
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField
          required
          label={label}
          error={fieldState.error}
          hint={hint}
        >
          {(props) => (
            <Select
              value={field.value}
              onValueChange={(value) => {
                field.onChange(value)
                onPicked?.(value)
              }}
            >
              <SelectTrigger ref={field.ref} onBlur={field.onBlur} {...props}>
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {options.map(({ value, label: name, waitsFor }) => (
                  <SelectItem
                    key={value}
                    value={value}
                    disabled={waitsFor !== undefined}
                  >
                    <OptionRow label={name} meta={waitsFor} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </DialogField>
      )}
    />
  )
}

// Why a supervisor is replaced. "Does not answer" is off until a phase has waited
// long enough.
export const reasonOptions = (
  isSilent: boolean,
  reasons: readonly (typeof givenReasons)[number][] = givenReasons
): PickOption[] =>
  reasons.map((reason) => ({
    value: reason,
    label: replacementReasonNames[reason],
    waitsFor:
      reason === "no_answer" && !isSilent
        ? `After ${SILENT_AFTER_WORKING_DAYS} working days`
        : undefined,
  }))
