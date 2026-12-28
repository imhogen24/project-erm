"use client"

import type {
  ComponentProps,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
} from "react"
import { z } from "zod"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { PdfPreviewField } from "@imhogen/ui/components/pdf-preview-field"
import { useFileAddress } from "@imhogen/ui/components/record-app"
import { TimeInput } from "@imhogen/ui/components/time-input"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { MultiPickCell } from "@imhogen/ui/components/multi-pick-cell"
import { drawingOfSignature } from "@imhogen/engine/fields/on-site-signature"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { firstWordOf } from "@imhogen/engine/fields/emphasis"
import { initialsOf } from "@imhogen/engine/fields/initials"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import type { FieldValue } from "@imhogen/engine/fields/values"
import { cn } from "@imhogen/ui/lib/utils"

// What the inputs hold while a person is typing: numbers stay text until the
// form hands its values over.
export type RawCell = string | boolean | Record<string, boolean>

export type RawRow = Record<string, RawCell>

export type RawValue = RawCell | RawRow[]

export const controlClass = "h-12 text-base md:text-base"

const signed = z.object({ signedBy: z.string(), signedAt: z.string() })

const flags = z.record(z.string(), z.boolean())

const words = z.string()

// The text an input holds, or nothing when the value is not text.
export function textOf(value: FieldValue | RawValue | undefined) {
  return words.safeParse(value).data
}

// The yes and no answers of a checklist, or nothing when there are none.
export function flagsOf(value: FieldValue | RawValue | undefined) {
  return flags.safeParse(value).data
}

export function checklistFlags(value: FieldValue | RawValue | undefined) {
  return flagsOf(value) ?? {}
}

// Whether a cell holds a signature.
export function isSignature(value: FieldValue | RawValue | undefined) {
  return signed.safeParse(value).success
}

// Who signed and on which day, or, `withTime`, at what time too, such as a
// technician's row of D8.3, signed at the start of a shift.
export function signatureText(
  value: FieldValue | RawValue | undefined,
  { withTime = false }: { withTime?: boolean } = {}
) {
  const signature = signed.safeParse(value).data

  if (!signature) {
    return "Not signed yet"
  }

  const when = new Date(signature.signedAt)

  if (Number.isNaN(when.getTime())) {
    return `Signed by ${signature.signedBy}`
  }

  const day = when.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })

  const time = when.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })

  return withTime
    ? `Signed by ${signature.signedBy} on ${day}, ${time}`
    : `Signed by ${signature.signedBy} on ${day}`
}

// Pressing the chosen option of a list that may stay empty again lets it go, like a
// checkbox. A required list keeps its answer: there is no reason to empty it. The
// list never reports choosing the same option twice, so the option itself
// listens. A mouse chooses on release, touch and pen on click, the keyboard on
// Enter or Space. A release the list holds back, such as the one that opened
// it, is left alone.
export function unpickWhen(chosen: boolean, unpick: () => void) {
  if (!chosen) {
    return {}
  }

  return {
    onPointerUp: (event: PointerEvent) => {
      if (!event.defaultPrevented && event.pointerType === "mouse") {
        unpick()
      }
    },
    // A mouse release that just chose this option is followed by a click, so
    // the click counts only for touch and pen.
    onClick: (event: MouseEvent) => {
      const native = event.nativeEvent
      const pointerType = "pointerType" in native ? native.pointerType : ""

      if (pointerType === "touch" || pointerType === "pen") {
        unpick()
      }
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        unpick()
      }
    },
  }
}

const readOnlyBlock = "py-2 text-sm text-muted-foreground"

const inputType = {
  text: "text",
  number: "number",
  time: "time",
  email: "email",
  fileLink: "url",
} as const

type Props = {
  cell: Field | Column
  id: string
  // What is saved, for blocks that are shown but never edited, or what the
  // person has typed.
  value: RawCell | FieldValue | undefined
  onChange: (value: RawCell) => void
  invalid?: boolean
  describedBy?: string
  required?: boolean
  // Extra classes for the text-like inputs, such as a shorter height in a
  // table cell.
  inputClassName?: string
  // Hint text for an empty text field, such as the column it fills.
  placeholder?: string
  // Whether the person may not change it, for a control that has to know it itself. The
  // others follow the fieldset they are in.
  disabled?: boolean
  // The saved record, so a signature drawn on site can show its drawing.
  recordId?: string
}

// The input for one field or one table cell. The label and the error message
// belong to whoever places it.
export function FieldControl({
  cell,
  id,
  value,
  onChange,
  invalid,
  describedBy,
  required,
  inputClassName = "",
  placeholder,
  disabled = false,
  recordId,
}: Props) {
  const fileAddress = useFileAddress()

  const shared = {
    id,
    "aria-required": required ? (true as const) : undefined,
    "aria-invalid": invalid ? (true as const) : undefined,
    "aria-describedby": describedBy,
  }

  const text = textOf(value) ?? ""

  if (cell.type === "table") {
    return null
  }

  if (cell.inherited || cell.systemFilled) {
    // A long text wraps, so all of it can be read on a phone too.
    if (cell.type === "longText") {
      return (
        <Textarea
          {...shared}
          readOnly
          tabIndex={-1}
          rows={1}
          value={text}
          placeholder={placeholder ?? "-"}
          className={cn(
            "system-input min-h-12 resize-none py-2.5 text-base md:text-base",
            inputClassName
          )}
        />
      )
    }

    return (
      <Input
        {...shared}
        readOnly
        // Nothing to type, so not a tab stop; its label still names it.
        tabIndex={-1}
        value={cell.type === "date" ? shownDay(text) : text}
        placeholder={placeholder ?? "-"}
        className={`${controlClass} system-input ${inputClassName}`}
      />
    )
  }

  // A first word set in bold, such as P3b.1's function names. Kept for an
  // empty cell too, so typing the first letter does not swap the input.
  if (
    cell.type === "text" &&
    "emphasis" in cell &&
    cell.emphasis === "firstWord"
  ) {
    return (
      <FirstWordInput
        {...shared}
        placeholder={placeholder}
        value={text}
        onChange={onChange}
        className={`${controlClass} ${inputClassName}`}
      />
    )
  }

  switch (cell.type) {
    case "instruction":
      return <p className={readOnlyBlock}>{cell.content}</p>
    case "staticList":
      return (
        <ul className={`${readOnlyBlock} list-inside list-disc`}>
          {cell.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )
    case "signature": {
      // One drawn on site, such as D11.1's driver's, shows its drawing on
      // the white it was drawn on.
      const drawing = recordId ? drawingOfSignature(value) : undefined

      return drawing && recordId ? (
        <div className="flex flex-col gap-2">
          <span className="drawing-preview" data-size="signature">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised */}
            <img
              src={fileAddress(recordId, drawing)}
              alt={`${cell.label}, as drawn`}
            />
          </span>
          <p className={readOnlyBlock}>{signatureText(value)}</p>
        </div>
      ) : (
        <p className={readOnlyBlock}>{signatureText(value)}</p>
      )
    }

    case "pdfPreview":
      return <PdfPreviewField field={cell} id={id} />
    // Drawn from the whole record by the form (DiagramField).
    case "diagram":
      return null
    case "longText":
      return (
        <Textarea
          {...shared}
          placeholder={placeholder}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          className={cn("min-h-28 text-base md:text-base", inputClassName)}
        />
      )
    case "boolean":
      return (
        <div className="flex h-12 items-center">
          <Checkbox
            {...shared}
            className="size-6 border-foreground/40 [&_svg]:size-4"
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
        </div>
      )
    case "time":
      return (
        <TimeInput
          {...shared}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          className={inputClassName}
        />
      )
    case "select": {
      // Several picks, such as D10.5's team members.
      if (cell.multiple) {
        return (
          <MultiPickCell
            table=""
            column={cell}
            id={id}
            value={text}
            onChange={onChange}
            disabled={disabled}
            invalid={invalid === true}
            describedBy={describedBy}
          />
        )
      }

      // A pick of a person shown by initials, such as D6.5.1's Modeler,
      // names them in full on hover and in its list.
      const initials =
        "showsInitials" in cell && cell.showsInitials && text !== ""

      return (
        <Select value={text} onValueChange={onChange}>
          <SelectTrigger
            {...shared}
            // What the answer means, such as Yes or Measured Fact.
            data-tone={"tones" in cell ? cell.tones?.[text] : undefined}
            // A long choice wraps and is never cut off, as on a phone. No padding once it
            // is disabled, so a locked answer lines up with the texts beside it.
            className={cn(
              text !== "" &&
                "h-auto min-h-(--control-height) whitespace-normal enabled:py-2",
              inputClassName
            )}
            title={initials ? text : cell.optionNames?.[text]}
          >
            {/* A pick of codes shows the code it holds, such as "M"; its
                list names each in full, "Material (M)". A saved pick no
                longer among the options, such as a supervisor who no longer
                holds the role, still shows as it was saved. */}
            <SelectValue placeholder={placeholder ?? "Choose an option"}>
              {initials
                ? initialsOf(text)
                : text !== "" &&
                    (cell.optionNames || !cell.options.includes(text))
                  ? text
                  : undefined}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {cell.options.map((option) => (
              <SelectItem
                key={option}
                value={option}
                disabled={cell.systemOptions?.includes(option)}
                {...unpickWhen(option === text && !cell.required, () =>
                  onChange("")
                )}
              >
                {cell.optionNames?.[option] ?? option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }

    case "checklist": {
      const answers = checklistFlags(value)

      return (
        <div
          role="group"
          id={id}
          aria-describedby={describedBy}
          className="flex flex-col gap-3"
        >
          {cell.items.map((item, index) => (
            <div key={item} className="flex items-center gap-3">
              <Checkbox
                id={`${id}-${index}`}
                className="border-foreground/40"
                aria-invalid={invalid ? true : undefined}
                checked={answers[item] === true}
                onCheckedChange={(checked) =>
                  onChange(
                    Object.fromEntries(
                      cell.items.map((each) => [
                        each,
                        each === item
                          ? checked === true
                          : (answers[each] ?? false),
                      ])
                    )
                  )
                }
              />
              <label htmlFor={`${id}-${index}`} className="text-sm">
                {item}
              </label>
            </div>
          ))}
        </div>
      )
    }

    case "currency":
    case "percentage":
      return (
        <div className="unit-field relative">
          {cell.type === "currency" && (
            <span
              aria-hidden
              className="unit-mark pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
            >
              GHS
            </span>
          )}
          <Input
            {...shared}
            type="number"
            inputMode="decimal"
            step="any"
            value={text}
            onChange={(event) => onChange(event.target.value)}
            className={`${controlClass} ${cell.type === "currency" ? "pl-12" : "pr-9"} ${inputClassName}`}
          />
          {cell.type === "percentage" && (
            <span
              aria-hidden
              className="unit-mark pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
            >
              %
            </span>
          )}
        </div>
      )
    case "date":
      return (
        <DatePicker
          id={id}
          value={text}
          onChange={onChange}
          invalid={invalid}
          required={required}
          describedBy={describedBy}
          className={inputClassName}
        />
      )

    case "text":
    case "number":
    case "email":
    case "fileLink": {
      // SAFETY: suggestions is an optional string[] set on text columns by the
      // page when another tool's rows supply type-or-pick options.
      const suggestions =
        "suggestions" in cell
          ? (cell as { suggestions?: string[] }).suggestions
          : undefined

      const listId = suggestions?.length ? `${id}-list` : undefined

      return (
        <>
          <Input
            {...shared}
            type={inputType[cell.type]}
            list={listId}
            placeholder={cell.type === "fileLink" ? "https://" : placeholder}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            className={`${controlClass} ${inputClassName}`}
          />
          {listId && suggestions && (
            <datalist id={listId}>
              {suggestions.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          )}
        </>
      )
    }
  }
}

// A text input whose first word reads in bold while it is not being typed
// in, such as the action word of P3b.1's function names
// (packages/engine/src/fields/emphasis.ts): the input's own text turns clear and a
// copy of it, the first word bold, sits over it. Typing shows the plain text
// again, so the stored value stays plain.
export function FirstWordInput({
  value,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<"input">, "onChange" | "value"> & {
  value: string
  onChange: (value: RawCell) => void
}) {
  const { first, rest } = firstWordOf(value)

  return (
    <div className="relative min-w-0">
      <Input
        {...props}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          className,
          "first-word-input peer text-transparent focus:text-foreground"
        )}
      />
      <div
        aria-hidden
        className="first-word-shown pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-2 text-base whitespace-pre peer-focus:invisible peer-disabled:opacity-50"
      >
        <span className="truncate">
          <strong className="font-semibold">{first}</strong>
          {rest}
        </span>
      </div>
    </div>
  )
}
