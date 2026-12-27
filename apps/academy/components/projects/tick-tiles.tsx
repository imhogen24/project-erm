"use client"

import { useId, type Ref } from "react"

import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"

type Tile<Value extends string> = {
  value: Value
  // In bold, such as "PL".
  name: string
  // After it, such as "Project Lead".
  detail?: string
}

// Tiles ticked one by one, of which several may be chosen.
export function TickTiles<Value extends string>({
  label,
  required = false,
  tiles,
  value,
  onChange,
  onBlur,
  firstRef,
  error,
}: {
  label: string
  // Whether at least one must be ticked. A group takes no aria-required, so its
  // description says it to a screen reader.
  required?: boolean
  tiles: readonly Tile<Value>[]
  value: Value[]
  onChange: (value: Value[]) => void
  onBlur: () => void
  // Takes the focus when none is ticked.
  firstRef: Ref<HTMLButtonElement>
  error?: { message?: string }
}) {
  const id = useId()
  const errorId = `${id}-error`
  const requiredId = `${id}-required`

  return (
    <Field data-invalid={error !== undefined}>
      <span aria-hidden className="text-sm font-medium">
        {label}
      </span>
      {required && (
        <span id={requiredId} hidden>
          Required
        </span>
      )}
      <div
        role="group"
        aria-label={label}
        aria-describedby={
          [required && requiredId, error && errorId]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className="grid gap-2"
      >
        {tiles.map((tile, index) => (
          <label key={tile.value} className="tile-choice items-center p-3">
            <Checkbox
              ref={index === 0 ? firstRef : undefined}
              className="border-foreground/40"
              aria-label={[tile.name, tile.detail].filter(Boolean).join(" ")}
              aria-invalid={error !== undefined}
              checked={value.includes(tile.value)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...value, tile.value]
                    : value.filter((each) => each !== tile.value)
                )
              }
              onBlur={onBlur}
            />
            <span className="flex min-w-0 gap-2 text-sm">
              <span className="shrink-0 font-semibold">{tile.name}</span>
              {tile.detail && (
                <span className="text-muted-foreground">{tile.detail}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <FieldError id={errorId} className="text-sm" errors={[error]} />
      )}
    </Field>
  )
}
