"use client"

import { ArrowLeftIcon } from "@phosphor-icons/react"
import type { FormValues } from "@imhogen/engine/fields/values"
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"

import { LeaveGuard } from "@imhogen/ui/components/leave-guard"
import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { StepButtons } from "@imhogen/ui/components/step-buttons"
import { ToolForm } from "@imhogen/ui/components/tool-form"
import { Button } from "@imhogen/ui/components/ui/button"
import { useSaveShortcut } from "@imhogen/ui/lib/open-forms"
import { useAutosaveOf } from "@imhogen/ui/lib/use-autosave"
import { keptPartsOf } from "@imhogen/ui/lib/use-form-steps"
import { AskFirst } from "@/components/ask-first"
import { LookDrawerBar } from "@/components/look/drawer"
import { FinalBoxes } from "@/components/minutes/final-boxes"
import { MinutesButtons, STATE_ID } from "@/components/minutes/minutes-buttons"
import {
  minutesControl,
  staysOpen,
} from "@/components/minutes/minutes-controls"
import { PLACE_ID } from "@/components/minutes/minutes-list"
import { SuggestionsBox } from "@/components/minutes/suggestions-box"
import type { SaveFirst } from "@/components/minutes/minutes-panel"
import { finalizeMinutesAction } from "@/lib/final-minutes-actions"
import {
  deleteMinutesAction,
  readMinutesAction,
  saveMinutesAction,
} from "@/lib/minutes-actions"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { useLoaded } from "@/components/minutes/use-loaded"
import { finalProblems } from "@/lib/minutes/complete"
import { formOf } from "@/lib/minutes/forms"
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
import { suggestionMessages, whyNotAccept } from "@/lib/minutes/suggestions"
import { minutesStateNames } from "@/lib/minutes/words"
import type { ShownMinutes } from "@/lib/minutes/shown"
import type { SaveResult } from "@/lib/run-change"
import {
  acceptSuggestionAction,
  rejectSuggestionAction,
} from "@/lib/suggestion-actions"

// What tells this form from the one of the page behind it.
const FORM = "minutes-"

const STALE = "Someone else saved these minutes. Reload to see their changes."

// One set of minutes, in place of the list.
export function MinutesDraft({
  title,
  projectId,
  minutesId,
  backLabel,
  saveFirstRef,
  onBack,
  onDeleted,
}: {
  // The panel's own name, for a screen reader.
  title: string
  projectId: string
  minutesId: string
  // Where the way back leads, such as "All minutes".
  backLabel: string
  saveFirstRef: RefObject<SaveFirst | undefined>
  onBack: () => void
  onDeleted: () => void
}) {
  const { answer, reload } = useLoaded(() =>
    readMinutesAction({ projectId, minutesId })
  )

  const back = useRef<HTMLButtonElement>(null)
  // What takes the focus once the minutes are read again after a step.
  const focusNext = useRef<string>(undefined)
  // How saving is going, beside the way back, so it stays in view.
  const [saying, setSaying] = useState<string>()

  // On opening the minutes, and on opening the panel that still shows them.
  useEffect(() => back.current?.focus(), [])

  useEffect(() => {
    const id = focusNext.current

    if (id && answer) {
      focusNext.current = undefined
      // After the dialog of the step has let go of it.
      setTimeout(() =>
        (
          document.getElementById(id) ?? document.getElementById(STATE_ID)
        )?.focus()
      )
    }
  }, [answer])

  return (
    <>
      <LookDrawerBar
        title={title}
        back={
          <Button
            ref={back}
            variant="ghost"
            onClick={onBack}
            className="look-drawer-back"
          >
            <ArrowLeftIcon aria-hidden />
            {backLabel}
          </Button>
        }
      >
        <div className="look-drawer-saving">
          {answer?.status === "found" && answer.found.canWrite && (
            <StepButtons form={FORM} />
          )}
          <p
            role="status"
            className="min-w-0 text-[0.8125rem] [overflow-wrap:anywhere] text-muted-foreground"
          >
            {saying}
          </p>
        </div>
      </LookDrawerBar>
      {answer?.status === "found" ? (
        <MinutesSheet
          key={answer.time}
          minutes={answer.found}
          saveFirstRef={saveFirstRef}
          onSaying={setSaying}
          onReload={(focusId) => {
            focusNext.current = focusId
            reload()
          }}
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

// Why each suggestion that no longer fits the rows cannot be accepted, by its ID.
const stopsOf = (
  suggestions: ShownMinutes["suggestions"],
  values: ShownMinutes["values"]
): Record<string, string> =>
  Object.fromEntries(
    suggestions.flatMap((suggestion) => {
      const why = whyNotAccept(suggestion, values)

      return why === undefined ? [] : [[suggestion.id, why]]
    })
  )

const isSame = (one: Record<string, string>, other: Record<string, string>) =>
  JSON.stringify(one) === JSON.stringify(other)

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
  onReload: (focusId?: string) => void
  onDeleted: () => void
}) {
  const { id, projectId, form, canWrite, canSign, final } = minutes
  const { definition } = form

  // SAFETY: the values were checked against the definition when they were saved.
  const values = minutes.values as FormValues
  const [title, setTitle] = useState(textIn(minutes.values, "title"))

  const [noteTakerId, setNoteTakerId] = useState(
    textIn(minutes.values, "noteTaker")
  )

  // Once Finalize found something missing, each cell says what it needs until it has it.
  const [asked, setAsked] = useState(false)
  const typedNow = useRef(minutes.values)
  const region = useRef<HTMLDivElement>(null)
  // Whether the last refusal marked cells. Any other means the panel is out of date.
  const marked = useRef(false)

  // The questions of a defense as they were saved last. Changing one here puts its
  // sign-off back to Pending at once, as saving it does on the server.
  const [signed, setSigned] = useState(tableOf(minutes.values, SIGNED_TABLE))

  const sheet = useAutosaveOf({
    recordId: id,
    updatedAt: minutes.savedAt,
    ...keptPartsOf(definition.fields),
    // A row removed in a save comes back as a new one.
    renewsFrom: values,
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

  useSaveShortcut(region, sheet.saveAsked, canWrite)

  // They follow what is typed, so a row changed by hand says so at once.
  const { suggestions } = minutes

  const [stops, setStops] = useState(() => stopsOf(suggestions, minutes.values))

  // While a suggestion is decided, and until the minutes are read again after it.
  const [isDeciding, setIsDeciding] = useState(false)

  // When the copy on the screen was saved.
  async function saveFirst() {
    return (await flush())
      ? (sheet.latest.current.updatedAt ?? minutes.savedAt)
      : undefined
  }

  // Saves what is typed first, then names the copy that is on the screen.
  async function finalize(): Promise<SaveResult> {
    marked.current = false

    const expectedSavedAt = await saveFirst()

    if (expectedSavedAt === undefined) {
      // The reason is beside the way back, and in the cells.
      marked.current = true

      return {
        status: "refused",
        message: suggestionMessages.notSaved,
        errors: {},
      }
    }

    const result = await finalizeMinutesAction({
      projectId,
      minutesId: id,
      expectedSavedAt,
    })

    if (result.status === "saved") {
      onReload(STATE_ID)
    } else if (result.marks) {
      marked.current = true
      setAsked(true)

      // What only the server found shows until the next save.
      const found = finalProblems(formOf(form.code), typedNow.current)

      sheet.setErrors(
        result.marks.filter(({ field, row, column }) =>
          found.every(
            (each) =>
              each.field !== field || each.row !== row || each.column !== column
          )
        )
      )
    }

    return result
  }

  function afterRefusal() {
    if (!marked.current) {
      onReload(STATE_ID)

      return false
    }

    const wrong = region.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]'
    )

    wrong?.focus()

    return Boolean(wrong)
  }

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
      undo: { savedRows: "asNew" },
      hasLiveValues: () => true,
      liveValues: (_form, typed) =>
        minutesSums(
          form,
          canSign || final ? typed : withHeldSignOffs(signed, typed)
        ),
      problems: canWrite
        ? (_form, typed) =>
            asked
              ? finalProblems(formOf(form.code), typed)
              : minutesProblems(form, typed)
        : undefined,
      staysOpen: (_field, column, row) => staysOpen(minutes, column, row),
      control: (at) =>
        minutesControl(minutes, at, (row = {}) => heldSignOff(signed, row)),
      // Someone from the team stays while they are on the project.
      mayRemoveRow: (field, row) =>
        field !== "attendance" ||
        !minutes.staying.some((person) => person === row.name),
      upload: () => Promise.reject(new Error("Minutes take no files")),
    }),
    [minutes, form, final, canWrite, canSign, signed, asked]
  )

  return (
    <div
      ref={region}
      role="region"
      aria-label={form.name}
      className="panel-sheet look-drawer-body look-minutes"
    >
      <div className="flex flex-col gap-2 px-2 pt-1">
        <h2 className="look-drawer-title">{title.trim() || "No title"}</h2>
        <p
          id={STATE_ID}
          tabIndex={-1}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground outline-none"
        >
          <span className="status-chip">
            {minutesStateNames[minutes.state]}
          </span>
          <span className="min-w-0">
            {form.name}, {minutes.place}
          </span>
        </p>
        <MinutesButtons
          minutes={minutes}
          noteTakerId={noteTakerId}
          finalize={finalize}
          saveFirst={saveFirst}
          onRefusedFinal={afterRefusal}
          onReload={onReload}
        />
      </div>
      {sheet.stale && (
        <div role="alert" className="look-stale">
          <p>{STALE}</p>
          <Button type="button" variant="secondary" onClick={() => onReload()}>
            Reload
          </Button>
        </div>
      )}
      {suggestions.length > 0 && (
        <SuggestionsBox
          suggestions={suggestions}
          stops={stops}
          mayDecide={canWrite && minutes.me.isStudent}
          onAccept={async (suggestionId) => {
            const expectedSavedAt = await saveFirst()

            return expectedSavedAt === undefined
              ? undefined
              : acceptSuggestionAction({
                  projectId,
                  minutesId: id,
                  suggestionId,
                  expectedSavedAt,
                })
          }}
          onReject={async (suggestionId) =>
            // The form is read again after it, so nothing typed may be left behind.
            (await flush())
              ? rejectSuggestionAction({
                  projectId,
                  minutesId: id,
                  suggestionId,
                })
              : undefined
          }
          onWorking={setIsDeciding}
          onReload={(focusId = STATE_ID) => onReload(focusId)}
        />
      )}
      <div inert={isDeciding} className="contents">
        <RecordAppProvider app={app}>
          <ToolForm
            tool={definition}
            values={values}
            errors={sheet.errors}
            given={sheet.given}
            readOnly={!canWrite}
            idPrefix={FORM}
            submits={false}
            onSave={(typed) => {
              // A status of final minutes is saved by its own list.
              if (!canWrite) {
                return
              }

              // SAFETY: a form's values are plain data.
              const now = typed as ShownMinutes["values"]

              typedNow.current = now
              setTitle(textIn(now, "title"))
              setNoteTakerId(textIn(now, "noteTaker"))
              setStops((was) => {
                const next = stopsOf(suggestions, now)

                // The same one, so typing draws nothing again.
                return isSame(was, next) ? was : next
              })
              sheet.changed(sendable(minutes, typed))
            }}
            // Enter in a field sends the form too. What is typed saves by itself.
            onSubmit={() => undefined}
          />
        </RecordAppProvider>
      </div>
      {final && <FinalBoxes final={final} />}
      {minutes.canDelete && (
        <div className="px-2">
          <AskFirst
            trigger={
              <Button type="button" variant="ghost" className="-ml-4">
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
