"use client"

import { useId, type ReactNode, type Ref } from "react"

import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"

type Tile<Value extends string> = {
  value: Value
  // In bold, such as "PL".
  name: string
  // After it, such as "Project Lead".
  detail?: string
  // How that is drawn where it is a state, with its ring.
  drawn?: ReactNode
  // Ticked, and cannot be unticked, such as whoever planned a meeting.
  isLocked?: boolean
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
  wrapsNames = false,
  stacksDetail = false,
  disabled = false,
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
  // Takes the focus when none is ticked. It is on the first tile that can be changed.
  firstRef?: Ref<HTMLButtonElement>
  // For names of any length, such as a person's: the words after one that does not fit
  // beside it go under it.
  wrapsNames?: boolean
  // Puts the detail line under the name, as in Attach PDFs.
  stacksDetail?: boolean
  // Disables every tile while a save is running.
  disabled?: boolean
  error?: { message?: string }
}) {
  const id = useId()
  const errorId = `${id}-error`
  const requiredId = `${id}-required`
  const first = tiles.find(({ isLocked }) => !isLocked)

  return (
    <Field data-invalid={error !== undefined}>
      <span aria-hidden className="look-label">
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
        {tiles.map((tile) => (
          <label key={tile.value} className="tile-choice items-center p-3">
            <Checkbox
              ref={tile === first ? firstRef : undefined}
              // One tile that is locked must not fade the boxes of the others.
              className="group-has-disabled/field:opacity-100 disabled:opacity-50!"
              aria-label={[tile.name, tile.detail].filter(Boolean).join(" ")}
              aria-invalid={error !== undefined}
              checked={tile.isLocked || value.includes(tile.value)}
              disabled={disabled || tile.isLocked}
              onCheckedChange={(checked) => {
                if (disabled) {
                  return
                }

                onChange(
                  checked
                    ? [...value, tile.value]
                    : value.filter((each) => each !== tile.value)
                )
              }}
              onBlur={onBlur}
            />
            <span
              className={cn(
                "look-text-small flex min-w-0 gap-x-2",
                stacksDetail
                  ? "flex-col [overflow-wrap:anywhere]"
                  : wrapsNames && "flex-wrap [overflow-wrap:anywhere]"
              )}
            >
              <span
                className={cn(
                  "font-semibold",
                  !wrapsNames && !stacksDetail && "shrink-0"
                )}
              >
                {tile.name}
              </span>
              {tile.drawn ||
                (tile.detail && (
                  <span className="look-ink-quiet">{tile.detail}</span>
                ))}
            </span>
          </label>
        ))}
      </div>
      {error && <FieldError id={errorId} errors={[error]} />}
    </Field>
  )
}
