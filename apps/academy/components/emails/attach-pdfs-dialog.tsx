"use client"

import { useId, useMemo, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@imhogen/ui/components/ui/dialog"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { holdsEveryWord } from "@imhogen/ui/lib/search-options"
import { LookSearchField } from "@/components/look/search-field"
import { LookState } from "@/components/look/state"
import { TickTiles } from "@/components/projects/tick-tiles"
import {
  attachmentMessages,
  MOST_EMAIL_PDFS,
  pickKey,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import type {
  AttachableGroup,
  AttachableOption,
} from "@/lib/project-emails/shown"
import { wordOf } from "@/lib/states"

export const ATTACH_PDFS_ID = "attach-email-pdfs"

// What says more about it under its name: the screen or the day it is from, or its state.
const detailOf = ({ detail, state }: AttachableOption) =>
  detail ?? (state && wordOf("pdf", state))

// Dialog that lists every PDF the person may attach to the draft, grouped by phase,
// Thesis and Minutes, with a search box and tick tiles. Save hands the ticks to the draft
// and closes: the draft saves itself, so the dialog has nothing to wait for.
export function AttachPdfsDialog({
  attachable,
  attached,
  onSave,
}: {
  attachable: readonly AttachableGroup[]
  attached: readonly EmailPick[]
  onSave: (picks: EmailPick[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState<string>()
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
            [item.name, detailOf(item), group.heading].join(" "),
            search
          )
        ),
      }))
      .filter(({ items }) => items.length > 0)
  }, [attachable, search])

  function handleOpenChange(next: boolean) {
    setOpen(next)

    if (next) {
      setSearch("")
      setPicked(attached.map(pickKey).filter((key) => optionByKey.has(key)))
      setError(undefined)
    }
  }

  function toggleGroup(
    groupItems: readonly AttachableOption[],
    nextGroupKeys: string[]
  ) {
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

  function save() {
    const picks = picked.flatMap((key): EmailPick[] => {
      const option = optionByKey.get(key)

      return option ? [{ kind: option.kind, targetId: option.targetId }] : []
    })

    onSave(picks)
    setOpen(false)
  }

  const pickedSet = new Set(picked)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button id={ATTACH_PDFS_ID} type="button" variant="secondary">
          Attach PDFs
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="flex flex-col sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>Attach PDFs</DialogTitle>
        </DialogHeader>
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <LookSearchField
            label="Search PDFs"
            placeholder="Search PDFs"
            value={search}
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="flex flex-col gap-1">
            <p role="status" className="look-beside">
              {picked.length} of {MOST_EMAIL_PDFS} attached
            </p>
            {error && <FieldError role="alert">{error}</FieldError>}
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
                  tiles={group.items.map((item) => ({
                    value: pickKey(item),
                    name: item.name,
                    detail: detailOf(item),
                    drawn: item.detail === undefined && item.state && (
                      <LookState kind="pdf" is={item.state} />
                    ),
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
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
