"use client"

import { PlusIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useId, useState, useTransition } from "react"

import { DatePicker } from "@/components/date-picker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

type Raise = (values: {
  projectId: string
  toolId: string
  raisedFor: string
}) => Promise<
  { status: "raised"; cycle: number } | { status: "error"; message: string }
>

// New RFQ, or the New button of any tool of many records: asks which row
// of the earlier tool the record is for, such as a D7.2 category, or with
// `picksDay` which day, such as D8.2's shift, raises it and opens it.
export function RaiseRecord({
  projectId,
  toolId,
  noun,
  label,
  options,
  picksDay = false,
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
  raise: Raise
}) {
  const router = useRouter()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit() {
    if (picked === "") {
      setError(`Choose a ${label.toLowerCase()} first.`)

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
            {picksDay ? " started." : " raised."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id}>{label}</Label>
          {picksDay ? (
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
                    {option}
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
              ? picksDay
                ? "Starting…"
                : "Raising…"
              : `${picksDay ? "Start" : "Raise"} ${noun}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
