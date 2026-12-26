"use client"

import type { ComponentProps } from "react"

import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { DialogField } from "@/components/groups/form-dialog"

// A reason to type in a dialog.
export function ReasonField({
  label,
  field,
  error,
}: {
  label: string
  field: ComponentProps<typeof Textarea>
  error?: { message?: string }
}) {
  return (
    <DialogField required label={label} error={error}>
      {(props) => (
        <Textarea
          {...field}
          {...props}
          className="min-h-24 text-base md:text-base"
        />
      )}
    </DialogField>
  )
}
