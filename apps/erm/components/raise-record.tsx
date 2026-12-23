"use client"

import { PlusIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useId, useState, useTransition } from "react"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import { Input } from "@imhogen/ui/components/ui/input"
import { Label } from "@imhogen/ui/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { shownDay } from "@imhogen/engine/fields/shown-day"

type Raise = (values: {
  projectId: string
  toolId: string
  raisedFor: string
}) => Promise<
  { status: "raised"; cycle: number } | { status: "error"; message: string }
>

// New RFQ, or the New button of any tool of many records: asks which row
// of the earlier tool the record is for, such as a D7.2 category, or with
// `picksDay` which day, such as D8.2's shift, with `listsDays` which of
// the days listed, such as D8.3's shifts with a locked D8.2, or with
// `picksName` the name typed, such as D8.4's batch, raises it and opens it.
export function RaiseRecord({
  projectId,
  toolId,
  noun,
  label,
  options,
  picksDay = false,
  listsDays = false,
  picksName = false,
  raise,
}: {
  projectId: string
  toolId: string
  noun: string
  // What a record is raised for, such as "Category".
  label: string
  options: string[]
  // Any free day picked from a calendar, in place of `options`.
  picksDay?: boolean
  // `options` are days, each shown as the date picker shows one.
  listsDays?: boolean
  // A name typed in, in place of `options`.
  picksName?: boolean
  raise: Raise
}) {
  // A record raised for a day or a name is started, as a shift or a batch
  // is.
  const forDay = picksDay || listsDays || picksName

  const router = useRouter()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit() {
    if (picked.trim() === "") {
      setError(
        picksName
          ? `Type the ${label.toLowerCase()} first.`
          : `Choose a ${label.toLowerCase()} first.`
      )

      return
    }

    startTransition(async () => {
      const result = await raise({ projectId, toolId, raisedFor: picked })

      if (result.status === "error") {
        setError(result.message)

        return
      }

      setOpen(false)
      router.push(
        `/projects/${projectId}/tools/${toolId}?cycle=${result.cycle}`
      )
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden weight="bold" />
          New {noun}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New {noun}</DialogTitle>
          <DialogDescription>
            The {label.toLowerCase()} cannot be changed once the {noun} is
            {forDay ? " started." : " raised."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id}>{label}</Label>
          {picksName ? (
            <Input
              id={id}
              value={picked}
              onChange={(event) => {
                setPicked(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !pending) {
                  submit()
                }
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              autoComplete="off"
              required
            />
          ) : picksDay ? (
            <DatePicker
              id={id}
              value={picked}
              onChange={(value) => {
                setPicked(value)
                setError(null)
              }}
              invalid={error !== null}
              required
              describedBy={error ? `${id}-error` : undefined}
              className="w-full"
            />
          ) : (
            <Select
              value={picked}
              onValueChange={(value) => {
                setPicked(value)
                setError(null)
              }}
            >
              <SelectTrigger
                id={id}
                className="w-full"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
              >
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option} value={option}>
                    {listsDays ? shownDay(option) : option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {error && (
            <p
              id={`${id}-error`}
              role="alert"
              className="text-sm text-destructive"
            >
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={pending}>
            {pending
              ? forDay
                ? "Starting…"
                : "Raising…"
              : `${forDay ? "Start" : "Raise"} ${noun}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
