"use client"

import { ArrowLeftIcon } from "@phosphor-icons/react"
import { keptColumnsOf } from "@imhogen/engine/fields/kept-ids"
import type { FormValues } from "@imhogen/engine/fields/values"
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"

import { LeaveGuard } from "@imhogen/ui/components/leave-guard"
import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { ToolForm } from "@imhogen/ui/components/tool-form"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import { useAutosaveOf } from "@imhogen/ui/lib/use-autosave"
import { AskFirst } from "@/components/ask-first"
import { minutesControl } from "@/components/minutes/minutes-controls"
import { PLACE_ID } from "@/components/minutes/minutes-list"
import type { SaveFirst } from "@/components/minutes/minutes-panel"
import {
  deleteMinutesAction,
  readMinutesAction,
  saveMinutesAction,
} from "@/lib/minutes-actions"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { useLoaded } from "@/components/minutes/use-loaded"
import { minutesSums } from "@/lib/minutes/form-sums"
import { minutesProblems } from "@/lib/minutes/problems"
import { textIn } from "@/lib/minutes/rows"
import {
  heldSignOff,
  savedRows,
  SIGNED_TABLE,
  withHeldSignOffs,
  withoutSignOffs,
} from "@/lib/minutes/sign-off"
import { tableOf } from "@/lib/gate"
import { minutesStateNames } from "@/lib/minutes/words"
import type { ShownMinutes } from "@/lib/minutes/shown"

const STALE = "Someone else saved these minutes. Reload to see their changes."

// One set of minutes, in place of the list.
export function MinutesDraft({
  projectId,
  minutesId,
  saveFirstRef,
  onBack,
  onDeleted,
}: {
  projectId: string
  minutesId: string
  saveFirstRef: RefObject<SaveFirst | undefined>
  onBack: () => void
  onDeleted: () => void
}) {
  const { answer, reload } = useLoaded(() =>
    readMinutesAction({ projectId, minutesId })
  )

  const back = useRef<HTMLButtonElement>(null)
  // How saving is going, beside the way back, so it stays in view.
  const [saying, setSaying] = useState<string>()

  // On opening the minutes, and on opening the panel that still shows them.
  useEffect(() => back.current?.focus(), [])

  return (
    <>
      <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-4 border-b px-4 py-2">
        <Button
          ref={back}
          variant="ghost"
          onClick={onBack}
          className="h-10 gap-2 px-2 text-sm"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All minutes
        </Button>
        <p role="status" className="min-w-0 text-sm [overflow-wrap:anywhere]">
          {saying}
        </p>
      </div>
      {answer?.status === "found" ? (
        <MinutesSheet
          key={answer.time}
          minutes={answer.found}
          saveFirstRef={saveFirstRef}
          onSaying={setSaying}
          onReload={reload}
          onDeleted={onDeleted}
        />
      ) : (
        <NotLoaded message={answer?.message} onAgain={reload} />
      )}
    </>
  )
}

// What the form holds, as the server takes it: without what the app fills in and without
// what is empty. Only the supervisor sends the sign-offs of a defense.
function sendable(
  { form, canSign }: ShownMinutes,
  values: FormValues
): FormValues {
  const ofApp = new Set(
    form.definition.fields.flatMap(({ key, systemFilled }) =>
      systemFilled ? [key] : []
    )
  )

  // SAFETY: a form's values are plain data.
  const typed = values as ShownMinutes["values"]

  // SAFETY: only keys are left out, so they are the form's values still.
  return Object.fromEntries(
    Object.entries(canSign ? typed : withoutSignOffs(typed)).filter(
      ([key, value]) =>
        !ofApp.has(key) &&
        value !== "" &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0)
    )
  ) as FormValues
}

function MinutesSheet({
  minutes,
  saveFirstRef,
  onSaying,
  onReload,
  onDeleted,
}: {
  minutes: ShownMinutes
  saveFirstRef: RefObject<SaveFirst | undefined>
  onSaying: (line: string | undefined) => void
  onReload: () => void
  onDeleted: () => void
}) {
  const { id, projectId, form, canWrite, canSign } = minutes
  const { definition } = form

  // SAFETY: the values were checked against the definition when they were saved.
  const values = minutes.values as FormValues
  const [title, setTitle] = useState(textIn(minutes.values, "title"))

  // The questions of a defense as they were saved last. Changing one here puts its
  // sign-off back to Pending at once, as saving it does on the server.
  const [signed, setSigned] = useState(tableOf(minutes.values, SIGNED_TABLE))

  const sheet = useAutosaveOf({
    recordId: id,
    updatedAt: minutes.savedAt,
    kept: keptColumnsOf(definition.fields),
    staleLine: "Not saved.",
    save: async ({ values: typed, expectedUpdatedAt }) => {
      // SAFETY: a form's values are plain data.
      const sent = typed as ShownMinutes["values"]

      const result = await saveMinutesAction({
        projectId,
        minutesId: id,
        values: sent,
        expectedSavedAt: expectedUpdatedAt ?? minutes.savedAt,
      })

      if (result.status === "done" && !canSign) {
        setSigned((was) =>
          savedRows(was, sent, result.givenIds?.[SIGNED_TABLE])
        )
      }

      return result
    },
  })

  const { flush, footLine } = sheet

  useEffect(() => {
    saveFirstRef.current = flush
  })

  useEffect(
    () => () => {
      saveFirstRef.current = undefined
      onSaying(undefined)
    },
    [saveFirstRef, onSaying]
  )

  useEffect(() => onSaying(footLine), [footLine, onSaying])

  const app = useMemo(
    (): RecordApp => ({
      hasLiveValues: () => true,
      liveValues: (_form, typed) =>
        minutesSums(form, canSign ? typed : withHeldSignOffs(signed, typed)),
      problems: canWrite
        ? (_form, typed) => minutesProblems(form, typed)
        : undefined,
      control: (at) =>
        minutesControl(minutes, at, (row = {}) => heldSignOff(signed, row)),
      // Someone from the team stays while they are on the project.
      mayRemoveRow: (field, row) =>
        field !== "attendance" ||
        !minutes.staying.some((person) => person === row.name),
      upload: () => Promise.reject(new Error("Minutes take no files")),
    }),
    [minutes, form, canWrite, canSign, signed]
  )

  return (
    <div
      role="region"
      aria-label={form.name}
      className="flex min-h-0 flex-1 flex-col gap-6 overflow-x-hidden overflow-y-auto p-4 sm:p-6"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
          {title.trim() || "No title"}
        </h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <Badge variant="secondary">{minutesStateNames[minutes.state]}</Badge>
          {form.name}, {minutes.place}
        </p>
      </div>
      {sheet.stale && (
        <div
          role="alert"
          className="sticky top-0 z-10 flex flex-col gap-3 border border-destructive/40 bg-popover p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-sm text-destructive">{STALE}</p>
          <Button type="button" variant="secondary" onClick={onReload}>
            Reload
          </Button>
        </div>
      )}
      <RecordAppProvider app={app}>
        <ToolForm
          tool={definition}
          values={values}
          errors={sheet.errors}
          given={sheet.given}
          readOnly={!canWrite}
          idPrefix="minutes-"
          submits={false}
          onSave={(typed) => {
            // SAFETY: a form's values are plain data.
            setTitle(textIn(typed as ShownMinutes["values"], "title"))
            sheet.changed(sendable(minutes, typed))
          }}
          // Enter in a field sends the form too. What is typed saves by itself.
          onSubmit={() => undefined}
        />
      </RecordAppProvider>
      {minutes.canDelete && (
        <div className="border-t border-foreground/20 pt-6">
          <AskFirst
            trigger={
              <Button type="button" variant="outline" className="h-12 px-6">
                Delete draft
              </Button>
            }
            title="Delete these minutes?"
            consequence="Everything written in them is gone for good."
            keep="Keep them"
            button="Delete draft"
            busyButton="Deleting…"
            focusAfter={PLACE_ID}
            run={async () => {
              const result = await deleteMinutesAction({
                projectId,
                minutesId: id,
              })

              if (result.status === "saved") {
                onDeleted()
              }

              return result
            }}
          />
        </div>
      )}
      <LeaveGuard active={canWrite && sheet.unsaved} flush={flush} />
    </div>
  )
}
