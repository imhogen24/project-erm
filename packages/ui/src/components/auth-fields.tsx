"use client"

import { useState } from "react"
import { LockSimpleIcon, UserIcon } from "@phosphor-icons/react"
import type { ControllerFieldState } from "react-hook-form"
import { z } from "zod"

import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"

// The same as the server's and an invite's.
const MIN_PASSWORD_LENGTH = 8

export const newPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)

// The label of every field before signing in: one size on all of these pages.
export const authLabelClass = "text-sm"

export const authInputClass = "h-12 bg-background ps-10 text-base md:text-base"

export const authIconClass =
  "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"

type FieldProps = {
  // What react-hook-form's Controller gives the input.
  field: Omit<React.ComponentProps<typeof Input>, "id" | "type">
  fieldState: ControllerFieldState
}

export function FullNameField({ field, fieldState }: FieldProps) {
  return (
    <Field data-invalid={fieldState.invalid}>
      <FieldLabel htmlFor="name" className={authLabelClass}>
        Full name
      </FieldLabel>
      <div className="relative">
        <UserIcon className={authIconClass} />
        <Input
          {...field}
          id="name"
          autoComplete="name"
          className={authInputClass}
          aria-invalid={fieldState.invalid}
        />
      </div>
      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
    </Field>
  )
}

// A password the person chooses, with Show and Hide.
export function NewPasswordField({ field, fieldState }: FieldProps) {
  const [shown, setShown] = useState(false)

  return (
    <Field data-invalid={fieldState.invalid}>
      <FieldLabel htmlFor="password" className={authLabelClass}>
        Password
      </FieldLabel>
      <div className="relative">
        <LockSimpleIcon className={authIconClass} />
        <Input
          {...field}
          id="password"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          className={`${authInputClass} pe-16`}
          aria-invalid={fieldState.invalid}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute top-1/2 right-2 -translate-y-1/2"
          onClick={() => setShown((value) => !value)}
        >
          {shown ? "Hide" : "Show"}
        </Button>
      </div>
      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
    </Field>
  )
}
