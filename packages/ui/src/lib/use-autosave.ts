"use client"

import { useEffect, useRef, useState } from "react"

import type { FieldError } from "@imhogen/engine/records/validate"
import type { KeptColumn } from "@imhogen/engine/fields/kept-ids"
import type { RowPick } from "@imhogen/engine/fields/own-rows"
import type { ItemGridField } from "@imhogen/engine/tools/define-tool"
import type { FormValues } from "@imhogen/engine/fields/values"
import {
  learnIds,
  savedIdsIn,
  withKnownIds,
  withNewRows,
  withRenewed,
  type GivenIds,
  type SavedIds,
} from "@imhogen/ui/lib/kept-rows"

export type SaveResult =
  | {
      status: "done"
      recordId: string
      updatedAt: string
      givenIds?: Record<string, string[]>
    }
  | {
      status: "invalid"
      errors: FieldError[]
      recordId?: string
      updatedAt?: string
    }
  | { status: "stale" }
  | { status: "error"; message: string }

export type SaveInput = {
  projectId: string
  toolId: string
  cycle: number
  values: FormValues
  expectedUpdatedAt?: string
}

// What is typed and which copy it was typed over.
type Typed = Pick<SaveInput, "values" | "expectedUpdatedAt">

type Shared = {
  recordId?: string
  updatedAt?: string
  // The columns whose IDs the server gives as it saves. A row added since holds a
  // stand-in, which `given` says the ID of once it is saved.
  kept?: readonly KeptColumn[]
  // The tool's item grids. One that follows such rows sends the answers of a new row
  // with it.
  grids?: readonly ItemGridField[]
  // The picks of such rows in other cells, which go with the row they name.
  picks?: readonly RowPick[]
  // The rows the server has as the form opens, for a form with undo. A row that a save
  // removed and an undo brought back then goes as a new row, for a new ID. Left out, it
  // goes with the ID it had.
  renewsFrom?: FormValues
  // Called once everything typed is saved, such as to fetch the record
  // again for what only the server writes, such as a row's sign-off.
  onSaved?: () => void
}

type Options = Shared & {
  projectId: string
  toolId: string
  cycle: number
  save: (input: SaveInput) => Promise<SaveResult>
}

type OptionsOf = Shared & {
  save: (typed: Typed) => Promise<SaveResult>
  // What is said once someone else saved a newer copy.
  staleLine: string
}

// How long after the last edit a save goes, and how long after a dropped
// connection it tries again.
export const AUTOSAVE_DELAY = 800

const RETRY_DELAY = 3000

// How long "✓ Saved" is away before it answers a person who saves with nothing to save.
const ANSWER_DELAY = 150

const noneRenewed: GivenIds = new Map()

// Saves a tool's sheet as it is typed. Each edit saves a moment later; an edit
// made while a save is on its way is saved right after it. A failure drops
// what was queued, so an older copy is never saved over a newer one: the next
// edit saves the whole sheet again. When the connection drops, it tries the
// newest copy again until it gets through. `saveNow` waits for any save on its
// way, then saves what is on screen, and says whether it worked, so a step
// such as sending reads what was typed. `unsaved` is true while anything
// typed is not yet on the server, so leaving can be checked.
export const useAutosave = ({
  projectId,
  toolId,
  cycle,
  save,
  ...shared
}: Options) =>
  useAutosaveOf({
    ...shared,
    save: (typed) => save({ projectId, toolId, cycle, ...typed }),
    staleLine: "Not saved. Someone else saved this record.",
  })

// The same for a form that is no tool's sheet, such as Academy's meeting minutes: the
// caller says what is saved. `recordId` is then the ID of that.
export function useAutosaveOf({
  recordId: savedRecordId,
  updatedAt: savedUpdatedAt,
  save,
  staleLine,
  kept = [],
  grids = [],
  picks = [],
  renewsFrom,
  onSaved,
}: OptionsOf) {
  const [recordId, setRecordId] = useState(savedRecordId)
  const [updatedAt, setUpdatedAt] = useState(savedUpdatedAt)
  const [seen, setSeen] = useState({ id: savedRecordId, at: savedUpdatedAt })

  // The page hands a newer record after a refresh. A refresh read before a
  // later save landed hands an older copy of the same record, which never
  // replaces the newer one this screen saved, or the next save is stale.
  if (seen.id !== savedRecordId || seen.at !== savedUpdatedAt) {
    setSeen({ id: savedRecordId, at: savedUpdatedAt })

    const older =
      savedRecordId !== undefined &&
      savedRecordId === recordId &&
      savedUpdatedAt !== undefined &&
      updatedAt !== undefined &&
      Date.parse(savedUpdatedAt) < Date.parse(updatedAt)

    if (!older) {
      setRecordId(savedRecordId)
      setUpdatedAt(savedUpdatedAt)
    }
  }

  const [saving, setSaving] = useState<
    "idle" | "saving" | "saved" | "retrying"
  >("idle")

  const [message, setMessage] = useState<string>()
  const [errors, setErrors] = useState<FieldError[]>([])
  const [stale, setStale] = useState(false)
  const [unsaved, setUnsaved] = useState(false)

  // The ID of each row this screen added, once it is saved. The ref is read by the
  // next save, which may go before the screen is drawn again.
  const [given, setGiven] = useState<GivenIds>(new Map())
  const known = useRef<GivenIds>(new Map())
  // The IDs of the rows the server has. None for a form that sends every row as it is.
  const [opened] = useState(() => renewsFrom && savedIdsIn(kept, renewsFrom))
  const savedIds = useRef<SavedIds | undefined>(opened)

  const latest = useRef({ recordId, updatedAt })
  // The record the screen holds, kept even while a save is on its way, so a
  // failed save goes back to it instead of an older one.
  const shown = useRef({ recordId, updatedAt })
  const busy = useRef(false)
  const queued = useRef<FormValues | null>(null)
  // The newest values typed, so a step never saves an older copy.
  const newest = useRef<FormValues | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined)
  const answer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // The same as `unsaved`, read at once by a save that ends.
  const dirty = useRef(false)
  // False once the screen is gone, so a late failure never tries again.
  const active = useRef(true)

  useEffect(() => {
    shown.current = { recordId, updatedAt }

    if (!busy.current) {
      latest.current = { recordId, updatedAt }
    }
  }, [recordId, updatedAt])

  useEffect(() => {
    active.current = true

    return () => {
      active.current = false
      clearTimeout(timer.current)
      clearTimeout(retry.current)
      clearTimeout(answer.current)
    }
  }, [])

  function failed(line: string) {
    queued.current = null
    latest.current = shown.current
    setSaving("idle")
    setMessage(line)
  }

  async function saveValues(values: FormValues): Promise<boolean> {
    if (busy.current) {
      queued.current = values

      return false
    }

    busy.current = true
    clearTimeout(retry.current)
    setSaving("saving")

    try {
      let next: FormValues | null = values

      while (next) {
        const sent: FormValues = next

        // A row an undo brought back is looked at only here, when it is known what the
        // server has: a save may have been on its way as it came back.
        const { values: asked, standIns } = savedIds.current
          ? withNewRows(
              { kept, grids, picks },
              sent,
              savedIds.current,
              known.current
            )
          : { values: sent, standIns: noneRenewed }

        const result = await save({
          values: withKnownIds(kept, asked, known.current, grids, picks),
          expectedUpdatedAt: latest.current.updatedAt,
        })

        next = null

        if (result.status === "done") {
          if (result.givenIds) {
            known.current = withRenewed(
              learnIds(kept, asked, result.givenIds, known.current),
              standIns
            )
            setGiven(known.current)

            if (savedIds.current) {
              savedIds.current = result.givenIds
            }
          }

          latest.current = {
            recordId: result.recordId,
            updatedAt: result.updatedAt,
          }
          setRecordId(result.recordId)
          setUpdatedAt(result.updatedAt)
          setSaving("saved")
          setMessage(undefined)
          setErrors([])
          next = queued.current
          queued.current = null

          // Saved up to date, unless something newer waits to go.
          if (!next && newest.current === sent) {
            dirty.current = false
            setUnsaved(false)
            onSaved?.()
          }
        } else if (result.status === "stale") {
          setStale(true)
          failed(staleLine)

          return false
        } else if (result.status === "invalid") {
          setErrors(result.errors)
          failed(
            `Not saved: ${result.errors.map((error) => error.message).join("; ")}`
          )

          return false
        } else {
          failed(`Not saved. ${result.message}`)

          return false
        }
      }

      return true
    } catch {
      // The connection dropped: the newest copy goes again shortly.
      queued.current = null
      latest.current = shown.current
      setSaving("retrying")
      clearTimeout(retry.current)

      if (active.current) {
        retry.current = setTimeout(
          () => void saveValues(newest.current ?? values),
          RETRY_DELAY
        )
      }

      return false
    } finally {
      busy.current = false
    }
  }

  // Saves a moment after the last edit.
  function changed(values: FormValues) {
    newest.current = values
    dirty.current = true
    setUnsaved(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void saveValues(values), AUTOSAVE_DELAY)
  }

  // An edit made while this waits is the one saved, never the older copy it
  // was called with.
  async function saveNow(values: FormValues): Promise<boolean> {
    newest.current = values

    while (busy.current) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    clearTimeout(timer.current)
    clearTimeout(retry.current)
    queued.current = null

    return saveValues(newest.current)
  }

  // Saves anything typed that is not saved yet, now, such as before leaving
  // the page. True when nothing is left unsaved.
  async function flush(): Promise<boolean> {
    if (!dirty.current || !newest.current) {
      while (busy.current) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }

      return !dirty.current
    }

    // An edit made while this saved is still waiting, so not all is saved.
    return (await saveNow(newest.current)) && !dirty.current
  }

  // Saves at once what is not saved yet, because the person asked for it. With nothing to
  // save it says "✓ Saved" once more, after a moment without it, so they see an answer.
  async function saveAsked(): Promise<void> {
    if (dirty.current) {
      await flush()

      return
    }

    if (!(await flush())) {
      return
    }

    setMessage(undefined)
    setSaving("idle")
    clearTimeout(answer.current)
    answer.current = setTimeout(
      () => setSaving((now) => (now === "idle" ? "saved" : now)),
      ANSWER_DELAY
    )
  }

  // What the foot of the sheet says: the last message, else how saving went.
  let footLine = message

  if (!footLine && saving === "saving") {
    footLine = "Saving…"
  } else if (!footLine && saving === "saved") {
    footLine = "✓ Saved"
  } else if (!footLine && saving === "retrying") {
    footLine = "Not saved. Retrying…"
  }

  return {
    recordId,
    latest,
    changed,
    saveNow,
    flush,
    saveAsked,
    footLine,
    unsaved,
    given,
    // The values as the server takes them.
    outgoing: (values: FormValues) =>
      withKnownIds(kept, values, known.current, grids, picks),
    errors,
    setErrors,
    stale,
    setStale,
    setMessage,
    setRecord(next: { recordId: string; updatedAt: string }) {
      setRecordId(next.recordId)
      setUpdatedAt(next.updatedAt)
    },
  }
}
