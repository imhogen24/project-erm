"use client"

import { useEffect, useId, useRef, useState } from "react"

import { FieldError } from "@imhogen/ui/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import type { Ring } from "@/lib/states"
import { RingSign } from "@/components/look/state"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import type { PickResult } from "@/lib/final-minutes-actions"

// A list in a cell of finished minutes. It saves as it is picked, and a refusal stays
// under it. When somebody else changed the answer meanwhile, it takes theirs.
export function SavingSelect<Option extends string>({
  id,
  label,
  value,
  options,
  ringOf,
  save,
  onSaved,
}: {
  id?: string
  // For a list with no label of its own.
  label?: string
  value: Option
  options: readonly Option[]
  // Where the options are states, the ring of each.
  ringOf?: (option: Option) => Ring
  save: (value: Option, seen: Option) => Promise<PickResult>
  onSaved: (value: Option) => void
}) {
  const errorId = useId()
  const [sending, setSending] = useState<Option>()
  const [message, setMessage] = useState<string>()
  // The row may have changed while this was on its way.
  const saved = useRef(onSaved)

  useEffect(() => {
    saved.current = onSaved
  })

  async function pick(next: Option) {
    setMessage(undefined)
    setSending(next)

    // A lost connection throws.
    const result = await save(next, value).catch((): PickResult => ({
      status: "refused",
      message: NOT_SAVED,
    }))

    setSending(undefined)

    if (result.status === "saved") {
      saved.current(next)

      return
    }

    setMessage(result.message)

    const now = options.find((option) => option === result.now)

    if (now) {
      saved.current(now)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Select
        value={sending ?? value}
        onValueChange={(picked) => {
          const next = options.find((option) => option === picked)

          // Off while one is on its way, without losing the focus.
          if (next && next !== value && sending === undefined) {
            void pick(next)
          }
        }}
      >
        <SelectTrigger
          id={id}
          aria-label={label}
          aria-busy={sending !== undefined || undefined}
          aria-invalid={message !== undefined || undefined}
          aria-describedby={message ? errorId : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {ringOf && <RingSign ring={ringOf(option)} />}
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {message && (
        <FieldError id={errorId} role="alert">
          {message}
        </FieldError>
      )}
    </div>
  )
}
