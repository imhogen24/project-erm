"use client"

import { UsersThreeIcon } from "@phosphor-icons/react"
import type { ComponentProps } from "react"

import {
  authIconClass,
  authInputClass,
} from "@imhogen/ui/components/auth-fields"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"

// What to call the workspace, in Set up your account and on Your projects.
export function WorkspaceNameField({
  error,
  ...input
}: ComponentProps<typeof Input> & { error?: { message?: string } }) {
  const invalid = error !== undefined

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor="workspace-name" className="text-sm">
        Workspace Name
      </FieldLabel>
      <div className="relative">
        <UsersThreeIcon className={authIconClass} />
        <Input
          {...input}
          id="workspace-name"
          autoComplete="off"
          placeholder="KNUST MechEng Capstone 2026"
          className={authInputClass}
          aria-invalid={invalid}
          aria-describedby={invalid ? "workspace-name-error" : undefined}
        />
      </div>
      {invalid && <FieldError id="workspace-name-error" errors={[error]} />}
    </Field>
  )
}
