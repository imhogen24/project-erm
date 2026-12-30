"use client"

import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import { useRef, useState, type ReactNode } from "react"

import { drawingOfText } from "@imhogen/engine/fields/drawing-value"
import { newRow } from "@imhogen/engine/fields/fixed-rows"
import { withRowMoved } from "@imhogen/engine/fields/moved-row"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import { DrawingField } from "@imhogen/ui/components/drawing-field"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { MultiPickCell } from "@imhogen/ui/components/multi-pick-cell"
import {
  FieldControl,
  textOf,
  type RawCell,
  type RawRow,
} from "@imhogen/ui/components/field-control"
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

type Props = {
  field: TableField
  rows: RawRow[]
  onChange: (rows: RawRow[]) => void
  // Only the errors that name a row of this table.
  errors: FieldError[]
  // The saved record, so a canvas can be opened through it.
  recordId?: string
  // The person may only read it: every answer is text.
  disabled?: boolean
  // Put before every HTML id (ToolForm).
  idPrefix?: string
}

type Direction = "up" | "down"

// A table with the layout "stacked", such as the sections of an Academy thesis
// chapter: each row is a block as wide as the box, at every width, with its fields
// under each other and its buttons beside its name. A row is named by its place, such
// as "Section 2" (the `rowName` fallback).
export function RowBlocks({
  field,
  rows,
  onChange,
  errors,
  recordId,
  disabled = false,
  idPrefix = "",
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [removing, setRemoving] = useState<number | null>(null)
  // What the question names, kept while it closes.
  const [asked, setAsked] = useState(0)
  // Said to a screen reader once a row moved.
  const [moved, setMoved] = useState("")
  // Somebody asked for a row more than the table takes.
  const [askedMore, setAskedMore] = useState(false)

  const fullId = `${idPrefix}${field.key}-full`
  const kind = field.rowName?.fallback ?? "Row"
  const noun = kind.toLowerCase()

  const isFull = field.mostRows !== undefined && rows.length >= field.mostRows
  // Not said twice when the app says it of the table itself.
  const saysFull = askedMore && isFull && rows.length === field.mostRows

  const inBox = (selector: string) =>
    box.current?.querySelector<HTMLElement>(selector)

  // Where the keyboard goes on once a row is gone: the row now in its place, the last
  // one, or Add.
  function focusFrom(index: number) {
    const buttons = [
      ...(box.current?.querySelectorAll<HTMLElement>("[data-remove-row]") ??
        []),
    ]

    const next = buttons[index] ?? buttons.at(-1) ?? inBox("[data-add-row]")
    next?.focus()
  }

  function remove(index: number) {
    setAskedMore(false)
    onChange(rows.filter((_, each) => each !== index))
  }

  function askRemove(index: number) {
    if (field.confirmRemove) {
      setAsked(index)
      setRemoving(index)

      return
    }

    remove(index)
    requestAnimationFrame(() => focusFrom(index))
  }

  // The keyboard stays with the row that moves: on the same button, or on the other
  // one where the row is now the first or the last.
  function move(index: number, direction: Direction) {
    const to = direction === "up" ? index - 1 : index + 1

    onChange(withRowMoved(rows, index, to))
    setMoved(`${kind} ${index + 1} is now ${noun} ${to + 1} of ${rows.length}`)
    requestAnimationFrame(() =>
      (
        inBox(`[data-move-${direction}="${to}"]`) ??
        inBox(`[data-row="${to}"] [data-move-row]`)
      )?.focus()
    )
  }

  function add() {
    setAskedMore(isFull)

    if (isFull) {
      return
    }

    onChange([...rows, newRow(field)])
    requestAnimationFrame(() =>
      inBox(
        `[data-row="${rows.length}"] :is(input, textarea, [role="combobox"])`
      )?.focus()
    )
  }

  const setCell = (index: number, key: string, value: RawCell) =>
    onChange(
      rows.map((row, each) => (each === index ? { ...row, [key]: value } : row))
    )

  function moveButton(index: number, direction: Direction) {
    const Icon = direction === "up" ? ArrowUpIcon : ArrowDownIcon

    return (
      <IconButton
        label={`Move ${direction}, ${noun} ${index + 1}`}
        title={`Move ${direction}`}
        onClick={() => move(index, direction)}
        data-move-row
        {...{ [`data-move-${direction}`]: index }}
      >
        <Icon aria-hidden className="size-5" />
      </IconButton>
    )
  }

  return (
    <div ref={box} className="flex w-full flex-col">
      {rows.length === 0 && (
        <div className="px-4 py-4">
          {disabled ? (
            <EmptyState size="inline" title="None" />
          ) : (
            <EmptyState
              size="inline"
              title="Nothing here yet"
              description={`Press Add ${noun} to start the list.`}
            />
          )}
        </div>
      )}
      {rows.map((row, index) => (
        <div
          key={index}
          role="group"
          aria-label={`${kind} ${index + 1}`}
          data-row={index}
          className="flex min-w-0 flex-col gap-5 border-b border-foreground/20 p-4 last:border-b-0"
        >
          <div className="flex min-h-12 items-center justify-between gap-3">
            <h3 className="text-sm font-medium">
              {kind} {index + 1}
            </h3>
            {!disabled && (
              <div className="flex gap-2">
                {field.movableRows && index > 0 && moveButton(index, "up")}
                {field.movableRows &&
                  index < rows.length - 1 &&
                  moveButton(index, "down")}
                <IconButton
                  label={`Remove ${noun} ${index + 1}`}
                  title="Remove"
                  onClick={() => askRemove(index)}
                  data-remove-row={index}
                >
                  <TrashIcon aria-hidden className="size-5" />
                </IconButton>
              </div>
            )}
          </div>
          {field.columns.map((column) => (
            <BlockCell
              key={column.key}
              id={`${idPrefix}${field.key}-${index}-${column.key}`}
              column={column}
              where={`${noun} ${index + 1}`}
              value={row[column.key]}
              message={
                errors.find(
                  (error) => error.row === index && error.column === column.key
                )?.message
              }
              recordId={recordId}
              disabled={disabled}
              onChange={(value) => setCell(index, column.key, value)}
            />
          ))}
        </div>
      ))}
      {!disabled && (
        <div className="p-4">
          <Button
            type="button"
            variant="secondary"
            className="tile-action"
            data-add-row
            aria-describedby={saysFull ? fullId : undefined}
            onClick={add}
          >
            <PlusIcon aria-hidden />
            Add {noun}
          </Button>
          {saysFull && (
            <p
              id={fullId}
              role="alert"
              className="mt-2 text-sm text-destructive"
            >
              {field.mostRowsMessage}
            </p>
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {moved}
      </p>
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
      >
        <AlertDialogContent
          // Back to the row's button, or on to the next once it is gone.
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusFrom(asked)
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{`Remove ${noun} ${asked + 1}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {`This removes the ${noun} and everything in it.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing !== null) remove(removing)
                setRemoving(null)
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function IconButton({
  label,
  children,
  ...props
}: {
  label: string
  title: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={label}
      className="tile-action size-12 shrink-0"
      {...props}
    >
      {children}
    </Button>
  )
}

// One field of a block: its label over its control, or over its answer as text for
// someone who only reads.
function BlockCell({
  id,
  column,
  where,
  value,
  message,
  recordId,
  disabled,
  onChange,
}: {
  id: string
  column: Column
  // The row it is in, such as "section 2", for a screen reader.
  where: string
  value: RawCell | undefined
  message?: string
  recordId?: string
  disabled: boolean
  onChange: (value: RawCell) => void
}) {
  const text = textOf(value) ?? ""
  const describedBy = message ? `${id}-error` : undefined
  const isDrawing = column.type === "drawing"
  const picksRead = disabled && column.type === "select" && column.multiple
  const isText = disabled && (!isDrawing || text === "")

  const name = (
    <>
      {column.label}
      <span className="sr-only">, {where}</span>
      {column.required && !disabled && <span aria-hidden> *</span>}
    </>
  )

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {isText || isDrawing ? (
        <span className="text-sm font-medium">{name}</span>
      ) : (
        <label htmlFor={id} className="w-fit text-sm font-medium">
          {name}
        </label>
      )}
      {picksRead ? (
        <MultiPickCell
          table=""
          column={column}
          id={id}
          value={text}
          onChange={onChange}
          disabled
          invalid={message !== undefined}
          describedBy={describedBy}
        />
      ) : isText ? (
        <p className="text-base [overflow-wrap:anywhere] whitespace-pre-wrap text-[var(--text-body)]">
          {(column.type === "date" ? shownDay(text) : text) || "-"}
        </p>
      ) : isDrawing ? (
        <DrawingField
          id={id}
          label={`${column.label}, ${where}`}
          value={drawingOfText(text)}
          recordId={recordId}
          readOnly={disabled}
          invalid={message !== undefined}
          describedBy={describedBy}
          onChange={(drawing) =>
            onChange(drawing ? JSON.stringify(drawing) : "")
          }
        />
      ) : (
        <FieldControl
          cell={column}
          id={id}
          value={value}
          onChange={onChange}
          invalid={message !== undefined}
          describedBy={describedBy}
          required={column.required}
          recordId={recordId}
        />
      )}
      {message && (
        <p id={describedBy} role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  )
}
