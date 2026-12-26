"use client"

import type { Ref } from "react"

import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import { roleNames, teamRoles, type TeamRole } from "@/lib/role-names"

const ERROR_ID = "roles-error"

// The roles a student can hold, ticked one by one. A person can hold several.
export function RoleTiles({
  label = "Academy Role",
  value,
  onChange,
  onBlur,
  firstRef,
  error,
}: {
  label?: string
  value: TeamRole[]
  onChange: (value: TeamRole[]) => void
  onBlur: () => void
  firstRef: Ref<HTMLButtonElement>
  error?: { message?: string }
}) {
  return (
    <Field data-invalid={error !== undefined}>
      <span aria-hidden className="text-sm font-medium">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        aria-describedby={error ? ERROR_ID : undefined}
        className="grid gap-2"
      >
        {teamRoles.map((role, index) => (
          <label key={role} className="tile-choice items-center p-3">
            <Checkbox
              ref={index === 0 ? firstRef : undefined}
              className="border-foreground/40"
              aria-label={`${role} ${roleNames[role]}`}
              aria-invalid={error !== undefined}
              checked={value.includes(role)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...value, role]
                    : value.filter((each) => each !== role)
                )
              }
              onBlur={onBlur}
            />
            <span className="flex min-w-0 gap-2 text-sm">
              <span className="font-semibold">{role}</span>
              <span className="text-muted-foreground">{roleNames[role]}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <FieldError id={ERROR_ID} className="text-sm" errors={[error]} />
      )}
    </Field>
  )
}
