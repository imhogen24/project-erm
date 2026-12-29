"use client"

import { useId, useMemo, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { holdsEveryWord } from "@imhogen/ui/lib/search-options"
import { cn } from "@imhogen/ui/lib/utils"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { TickTiles } from "@/components/projects/tick-tiles"
import {
  attachmentMessages,
  MOST_EMAIL_PDFS,
  pickKey,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import type { AttachableGroup, AttachableOption } from "@/lib/project-emails/shown"

export const ATTACH_PDFS_ID = "attach-email-pdfs"

type SavePicksResult =
  | { status: "done" }
  | { status: "outdated"; message: string }
  | { status: "error"; message: string }

// Dialog that lists every PDF the person may attach to the draft, grouped by phase,
// Thesis and Minutes, with a search box and tick tiles.
export function AttachPdfsDialog({
  attachable,
  attached,
  disabled = false,
  onSave,
}: {
  attachable: readonly AttachableGroup[]
  attached: readonly EmailPick[]
  disabled?: boolean
  onSave: (picks: EmailPick[]) => Promise<SavePicksResult>
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const searchId = useId()
  const formId = useId()

  const optionByKey = useMemo(() => {
    const map = new Map<string, AttachableOption>()

    for (const group of attachable) {
      for (const item of group.items) {
        map.set(pickKey(item), item)
      }
    }

    return map
  }, [attachable])

  const filtered = useMemo(() => {
    if (search.trim() === "") {
      return attachable
    }

    return attachable
      .map((group) => ({
        heading: group.heading,
        items: group.items.filter((item) =>
          holdsEveryWord(
            [item.name, item.detail, group.heading].join(" "),
            search
          )
        ),
      }))
      .filter(({ items }) => items.length > 0)
  }, [attachable, search])

  function handleOpenChange(next: boolean) {
    if (saving) {
      return
    }

    setOpen(next)

    if (next) {
      setSearch("")
      setPicked(
        attached
          .map(pickKey)
          .filter((key) => optionByKey.has(key))
      )
      setError(undefined)
    }
  }

  function toggleGroup(
    groupItems: readonly AttachableOption[],
    nextGroupKeys: string[]
  ) {
    if (saving) {
      return
    }

    const pickedSet = new Set(picked)
    const groupKeys = groupItems.map(pickKey)
    const nextGroupSet = new Set(nextGroupKeys)

    const added = nextGroupKeys.filter((key) => !pickedSet.has(key))

    const removed = groupKeys.filter(
      (key) => pickedSet.has(key) && !nextGroupSet.has(key)
    )

    if (added.length > 0) {
      if (picked.length + added.length > MOST_EMAIL_PDFS) {
        setError(attachmentMessages.tooMany)

        return
      }

      setError(undefined)
      setPicked([...picked, ...added])

      return
    }

    if (removed.length > 0) {
      const removedSet = new Set(removed)

      setError(undefined)
      setPicked(picked.filter((key) => !removedSet.has(key)))
    }
  }

  async function save() {
    if (saving) {
      return
    }

    setSaving(true)
    setError(undefined)

    const picks = picked.flatMap((key): EmailPick[] => {
      const option = optionByKey.get(key)

      return option ? [{ kind: option.kind, targetId: option.targetId }] : []
    })

    const result = await onSave(picks).catch(
      (): SavePicksResult => ({ status: "error", message: NOT_SAVED })
    )

    setSaving(false)

    if (result.status === "done" || result.status === "outdated") {
      setOpen(false)

      return
    }

    setError(result.message)
  }

  const pickedSet = new Set(picked)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          id={ATTACH_PDFS_ID}
          type="button"
          variant="secondary"
          disabled={disabled}
        >
          Attach PDFs
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[calc(100svh-2rem)] flex-col sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Attach PDFs</DialogTitle>
        </DialogHeader>
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor={searchId} className="sr-only">
              Search PDFs
            </FieldLabel>
            <Input
              id={searchId}
              type="search"
              placeholder="Search PDFs"
              value={search}
              autoFocus
              disabled={saving}
              className={cn(controlClass, "text-foreground")}
              onChange={(event) => setSearch(event.target.value)}
            />
          </Field>
          <div className="flex flex-col gap-1">
            <p role="status" className="text-sm text-muted-foreground">
              {picked.length} of {MOST_EMAIL_PDFS} attached
            </p>
            {error && (
              <FieldError role="alert" className="text-sm">
                {error}
              </FieldError>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pr-1">
            {attachable.length === 0 ? (
              <EmptyState
                size="inline"
                drawing="flange"
                title="No PDFs available yet"
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                size="inline"
                drawing="bracket"
                title="Nothing fits"
              />
            ) : (
              filtered.map((group) => (
                <TickTiles
                  key={group.heading}
                  label={group.heading}
                  stacksDetail
                  disabled={saving}
                  tiles={group.items.map((item) => ({
                    value: pickKey(item),
                    name: item.name,
                    detail: item.detail,
                  }))}
                  value={group.items
                    .map(pickKey)
                    .filter((key) => pickedSet.has(key))}
                  onChange={(next) => toggleGroup(group.items, next)}
                  onBlur={() => undefined}
                />
              ))
            )}
          </div>
        </form>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
