"use client"

import type { ReactNode } from "react"
import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Input } from "@imhogen/ui/components/ui/input"
import { DialogField } from "@/components/groups/form-dialog"

// A line of text in a dialog's form.
export function TextField<Values extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  required = false,
  placeholder,
}: {
  control: Control<Values>
  name: FieldPath<Values>
  label: ReactNode
  type?: "text" | "email" | "tel"
  required?: boolean
  placeholder?: string
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required={required} label={label} error={fieldState.error}>
          {(props) => (
            <Input
              {...field}
              {...props}
              type={type}
              placeholder={placeholder}
              autoComplete="off"
              className={controlClass}
            />
          )}
        </DialogField>
      )}
    />
  )
}

// A phone number that may stay empty.
export function PhoneField<Values extends FieldValues>({
  control,
  name,
  label,
}: {
  control: Control<Values>
  name: FieldPath<Values>
  label: string
}) {
  return (
    <TextField
      control={control}
      name={name}
      label={
        <>
          {label}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </>
      }
      type="tel"
      placeholder="+233 XX XXX XXXX"
    />
  )
}
