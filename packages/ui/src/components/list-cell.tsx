"use client"

import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useRef, useState } from "react"

import { DrawingField } from "@imhogen/ui/components/drawing-field"
import { controlClass } from "@imhogen/ui/components/field-control"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { drawingOfValue } from "@imhogen/engine/fields/drawing-value"
import {
  itemHasDrawing,
  itemLabel,
  listItemsOfText,
  partIsBlank,
  textPartOf,
  type ListColumn,
  type ListItem,
} from "@imhogen/engine/fields/list-cell"

type Props = {
  column: ListColumn
  id: string
  // The items as one text, as the form holds them.
  value: string
  // What goes before each item's letter, such as the row's FID.
  after?: string
  recordId?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  onChange: (value: string) => void
}

// A list cell, such as P4.1a's Principles and Organs: one card per item,
// side by side and wrapping on a wide table, stacked on a phone. Each card
// shows its label, such as "2A", and its parts: a name to type and a picture
// on a canvas. The person adds items and removes them; the letters of the
// rest move up. An empty list shows one empty item to start on.
export function ListCell({
  column,
  id,
  value,
  after,
  recordId,
  disabled = false,
  invalid,
  describedBy,
  onChange,
}: Props) {
  const held = listItemsOfText(value)
  const items: ListItem[] = held.length > 0 ? held : [{}]
  const [removing, setRemoving] = useState<number>()
  // What the question names, kept while it closes.
  const [asked, setAsked] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const name = column.itemName

  function write(next: ListItem[]) {
    onChange(next.length === 0 ? "" : JSON.stringify(next))
  }

  function setPart(index: number, key: string, part: ListItem[string] | null) {
    write(
      items.map((item, at) => {
        if (at !== index) {
          return item
        }

        const rest = Object.fromEntries(
          Object.entries(item).filter(([held]) => held !== key)
        )

        return part === null || part === "" ? rest : { ...rest, [key]: part }
      })
    )
  }

  function remove(index: number) {
    setRemoving(undefined)
    write(items.filter((_, at) => at !== index))
  }

  // Where the keyboard goes on from an item's Remove: the item now in its place,
  // the last one, or Add once a single item is left, which has no Remove.
  function focusFrom(index: number) {
    const buttons = [
      ...(box.current?.querySelectorAll<HTMLElement>("[data-remove-item]") ??
        []),
    ]

    const next =
      buttons[index] ??
      buttons.at(-1) ??
      box.current?.querySelector<HTMLElement>("[data-add-item]")

    next?.focus()
  }

  // Removing an item with a picture asks first; any other goes at once
  // unless the list asks before every remove.
  function askToRemove(index: number) {
    if (column.confirmRemove || itemHasDrawing(column, items[index]!)) {
      setAsked(index)
      setRemoving(index)
    } else {
      remove(index)
      requestAnimationFrame(() => focusFrom(index))
    }
  }

  const named = (item: ListItem) => {
    const text = column.fields.find((part) => part.type !== "drawing")

    return text ? textPartOf(item, text.key) : ""
  }

  const tableLayout =
    column.labels === "numbers" &&
    column.fields.every((part) => part.type !== "drawing")

  return (
    <div
      ref={box}
      id={id}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={describedBy}
      className="flex flex-col gap-3"
    >
      {tableLayout ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-foreground/20">
                <th className="w-12 px-2 py-2 text-left font-medium text-muted-foreground">
                  SN
                </th>
                {column.fields.map((part) => (
                  <th
                    key={part.key}
                    className="px-2 py-2 text-left font-medium text-muted-foreground"
                  >
                    {part.label}
                  </th>
                ))}
                {!disabled && <th className="w-12 px-2 py-2" />}
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const label = itemLabel(after, index, column.labels)

                return (
                  <tr
                    key={index}
                    className="border-b border-foreground/10 align-top"
                  >
                    <td className="px-2 py-2 text-foreground">{label}</td>
                    {column.fields.map((part) => {
                      const partId = `${id}-${index}-${part.key}`
                      const text = textPartOf(item, part.key)

                      return (
                        <td key={part.key} className="px-2 py-2">
                          {disabled ? (
                            <p className="text-base break-words text-foreground">
                              {text || "-"}
                            </p>
                          ) : part.type === "longText" ? (
                            <Textarea
                              id={partId}
                              aria-label={`${part.label}, ${name} ${label}`}
                              value={text}
                              className="min-h-12 text-base md:text-base"
                              onChange={(event) =>
                                setPart(index, part.key, event.target.value)
                              }
                            />
                          ) : (
                            <Input
                              id={partId}
                              aria-label={`${part.label}, ${name} ${label}`}
                              value={text}
                              className={controlClass}
                              onChange={(event) =>
                                setPart(index, part.key, event.target.value)
                              }
                            />
                          )}
                        </td>
                      )
                    })}
                    {!disabled && (
                      <td className="px-2 py-2">
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${name} ${label}`}
                            title={`Remove this ${name}`}
                            data-remove-item
                            onClick={() => askToRemove(index)}
                          >
                            <TrashIcon aria-hidden className="size-5" />
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
          {items.map((item, index) => {
            const label = itemLabel(after, index, column.labels)
            const title = [label, named(item)].filter(Boolean).join(" ")

            return (
              <li
                key={index}
                aria-label={`${capitalised(name)} ${label}`}
                className="tile flex min-w-0 flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{label}</span>
                  {!disabled && items.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${name} ${label}`}
                      title={`Remove this ${name}`}
                      data-remove-item
                      onClick={() => askToRemove(index)}
                    >
                      <TrashIcon aria-hidden className="size-5" />
                    </Button>
                  )}
                </div>
                {column.fields.map((part) => {
                  const partId = `${id}-${index}-${part.key}`

                  if (part.type === "drawing") {
                    return (
                      <DrawingField
                        key={part.key}
                        id={partId}
                        label={title}
                        value={drawingOfValue(item[part.key])}
                        recordId={recordId}
                        readOnly={disabled}
                        compact
                        onChange={(drawing) =>
                          setPart(index, part.key, drawing)
                        }
                      />
                    )
                  }

                  const text = textPartOf(item, part.key)

                  if (disabled) {
                    return (
                      <p
                        key={part.key}
                        className="text-base break-words text-foreground"
                      >
                        {text || "-"}
                      </p>
                    )
                  }

                  const common = {
                    id: partId,
                    "aria-label": `${part.label}, ${name} ${label}`,
                    value: text,
                    "aria-required": part.required || undefined,
                    // Of an item that is missing, only the empty ones.
                    "aria-invalid":
                      (invalid && part.required && partIsBlank(text)) ||
                      undefined,
                    "aria-describedby": describedBy,
                  }

                  return part.type === "longText" ? (
                    <Textarea
                      key={part.key}
                      {...common}
                      className="min-h-12 text-base md:text-base"
                      onChange={(event) =>
                        setPart(index, part.key, event.target.value)
                      }
                    />
                  ) : (
                    <Input
                      key={part.key}
                      {...common}
                      placeholder={part.label}
                      className={controlClass}
                      onChange={(event) =>
                        setPart(index, part.key, event.target.value)
                      }
                    />
                  )
                })}
              </li>
            )
          })}
        </ul>
      )}
      {!disabled && (
        <Button
          type="button"
          variant="secondary"
          className="tile-action self-start"
          data-add-item
          onClick={() => write([...items, {}])}
        >
          <PlusIcon aria-hidden />
          Add {name}
        </Button>
      )}
      <AlertDialog
        open={removing !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(undefined)
          }
        }}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusFrom(asked)
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {name} {itemLabel(after, asked, column.labels)}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {itemHasDrawing(column, items[asked] ?? {})
                ? "Its picture is removed with it."
                : `This ${name} will be removed.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => removing !== undefined && remove(removing)}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function capitalised(text: string) {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}
