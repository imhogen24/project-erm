"use client"

import { useId } from "react"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"

// A pick list that narrows a list, with its name over it as over every other choice. Two
// stand in one line where a phone has the room, and share it.
export function LookFilterList<Value extends string>({
  name,
  value,
  options,
  onPick,
}: {
  name: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onPick: (value: Value) => void
}) {
  const id = useId()

  return (
    <div className="flex min-w-0 flex-[1_1_8rem] flex-col items-start gap-2 md:flex-none">
      <label htmlFor={id} className="look-label">
        {name}
      </label>
      <Select
        value={value}
        onValueChange={(next) =>
          onPick(
            options.find((option) => option.value === next)?.value ?? value
          )
        }
      >
        <SelectTrigger id={id} className="w-full min-w-0 md:w-auto md:min-w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
