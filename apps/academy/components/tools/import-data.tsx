"use client"

import { UploadSimpleIcon } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"

import { saveAll } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  DialogField,
  DialogForm,
  FormDialog,
  NOT_SAVED,
  type SaveForm,
} from "@/components/groups/form-dialog"
import {
  importMessages,
  MAX_IMPORT_BYTES,
  type CheckAnswer,
  type ImportReport,
  type SaveAnswer,
} from "@/lib/import-data"
import type { SaveResult } from "@/lib/run-change"

import { ImportReportLists, reportInWords } from "./import-report"

type Screen = { projectId: string; toolId: string }

type Actions = {
  check: (input: Screen & { content: Blob }) => Promise<CheckAnswer>
  save: (
    input: Screen & {
      content: Blob
      fileName: string
      updatedAt: string | null
    }
  ) => Promise<SaveAnswer>
}

// A file as it was when it was chosen, so what is saved is what was checked.
type Chosen = { fileName: string; content: Blob }

type Checked = Chosen & { report: ImportReport; updatedAt: string | null }

const refused = (message?: string): SaveResult => ({
  status: "refused",
  message,
  errors: {},
})

function ImportForm({
  check,
  save: load,
  sendForm,
  ...screen
}: Screen & Actions & { sendForm: SaveForm }) {
  const [checked, setChecked] = useState<Checked>()
  const [error, setError] = useState<string>()
  const [isChecking, setIsChecking] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  // Somebody saved the screen since the file was checked.
  const [isStale, setIsStale] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  // Only the last file that was chosen counts.
  const lastCheck = useRef(0)

  // What had the focus goes with each step, so the keyboard goes on to the next one.
  useEffect(() => {
    if (checked) {
      result.current?.focus()
    }
  }, [checked])

  useEffect(() => {
    if (error !== undefined) {
      input.current?.focus()
    }
  }, [error])

  async function answerFor(chosen: Chosen): Promise<CheckAnswer> {
    // What was just typed is part of what the file is compared with.
    if (!(await saveAll())) {
      return { status: "refused", message: importMessages.notSaved }
    }

    return check({ ...screen, content: chosen.content })
  }

  async function run(read: () => Promise<Chosen | string>) {
    const place = ++lastCheck.current

    setError(undefined)
    setChecked(undefined)
    setIsStale(false)
    setIsChecking(true)

    const chosen = await read().catch(() => importMessages.notRead)

    const answer: CheckAnswer =
      chosen instanceof Object
        ? await answerFor(chosen).catch((): CheckAnswer => ({
            status: "refused",
            message: "The file could not be checked. Try again.",
          }))
        : { status: "refused", message: chosen }

    if (place !== lastCheck.current) {
      return
    }

    setIsChecking(false)

    if (answer.status === "checked" && chosen instanceof Object) {
      const { updatedAt, toCorrect, changes, notTaken } = answer

      setChecked({
        ...chosen,
        updatedAt,
        report: { toCorrect, changes, notTaken },
      })
    } else {
      setError(
        answer.status === "refused" ? answer.message : importMessages.stale
      )
    }
  }

  const choose = (file: File) =>
    run(async () =>
      file.size > MAX_IMPORT_BYTES
        ? importMessages.tooLarge
        : {
            fileName: file.name,
            content: new Blob([await file.arrayBuffer()], { type: file.type }),
          }
    )

  async function saveChecked({ fileName, content, updatedAt }: Checked) {
    const loaded = { fileName, content, updatedAt }
    const answer = await load({ ...screen, ...loaded })

    if (answer.status === "saved") {
      // The sheet keeps the answers it began with, so only a new page shows those of the
      // file. Until it is there the dialog says Saving….
      window.location.reload()

      return new Promise<SaveResult>(() => {})
    }

    if (answer.status === "stale") {
      setIsStale(true)

      return refused(importMessages.stale)
    }

    if (answer.status === "refused") {
      return refused(answer.message)
    }

    const { toCorrect, changes, notTaken } = answer

    setChecked({ ...loaded, report: { toCorrect, changes, notTaken } })

    return refused(toCorrect.length > 0 ? NOT_SAVED : undefined)
  }

  async function submit(file: Checked) {
    if (isStale) {
      await run(async () => file)

      return
    }

    setIsSaving(true)
    await sendForm(
      () => saveChecked(file),
      () => {}
    )
    setIsSaving(false)
  }

  return (
    <>
      <div className={checked ? "hidden" : undefined}>
        <DialogField
          label="Data file"
          required
          error={error === undefined ? undefined : { message: error }}
        >
          {(control) => (
            <Input
              {...control}
              ref={input}
              type="file"
              accept=".json,application/json"
              className="h-(--control-height) px-3 text-sm file:mr-3 file:h-full file:text-sm md:text-sm"
              // So the same file, once corrected, can be chosen again.
              onClick={(event) => {
                event.currentTarget.value = ""
              }}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]

                if (file) {
                  void choose(file)
                }
              }}
            />
          )}
        </DialogField>
      </div>
      <p role="status" className={checked ? "sr-only" : "text-sm empty:hidden"}>
        {isChecking ? "Checking…" : checked && reportInWords(checked.report)}
      </p>
      {checked && (
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div
              ref={result}
              tabIndex={-1}
              className="min-w-0 text-sm font-medium [overflow-wrap:anywhere] outline-none"
            >
              {checked.fileName}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => input.current?.click()}
            >
              Choose another file
            </Button>
          </div>
          <ImportReportLists report={checked.report} />
        </div>
      )}
      {checked && (
        <DialogForm
          busy={isSaving}
          button={isStale ? "Check again" : "Save changes"}
          busyButton="Saving…"
          isOff={
            checked.report.toCorrect.length > 0 ||
            checked.report.changes.length === 0
          }
          onSubmit={() => void submit(checked)}
        />
      )}
    </>
  )
}

// The button in the top bar of a screen, and its dialog: choose a file that Export data
// gave, see what it would change, and save that.
export function ImportData(props: Screen & Actions) {
  return (
    <FormDialog
      isWide
      title="Import data"
      trigger={
        <Button variant="outline" className="h-10 gap-2 px-4">
          <UploadSimpleIcon aria-hidden className="size-4" />
          Import data
        </Button>
      }
    >
      {(save) => <ImportForm {...props} sendForm={save} />}
    </FormDialog>
  )
}
