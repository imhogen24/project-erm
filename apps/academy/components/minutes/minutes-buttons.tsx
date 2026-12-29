"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { DownloadSimpleIcon } from "@phosphor-icons/react"
import { useRef } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { SUGGEST_ID, SuggestItems } from "@/components/minutes/suggest-items"
import { SUGGESTIONS_ID } from "@/components/minutes/suggestions-box"
import { ReasonField } from "@/components/projects/reason-field"
import {
  approveMinutesAction,
  correctMinutesAction,
} from "@/lib/final-minutes-actions"
import {
  correctionFields,
  type CorrectionFields,
} from "@/lib/minutes/correction"
import type { ShownMinutes } from "@/lib/minutes/shown"
import {
  whyNotApprove,
  whyNotCorrect,
  whyNotFinalize,
} from "@/lib/minutes/steps"
import { notUsed } from "@/lib/minutes/suggestions"
import { minutesPdfPath } from "@/lib/project-paths"
import type { SaveResult } from "@/lib/run-change"

// Where the focus goes once the minutes are read again after a step.
export const STATE_ID = "minutes-state"

const CORRECT_ID = "minutes-correct"

type At = Pick<ShownMinutes, "projectId" | "id">

function CorrectionForm({
  at: { projectId, id },
  save,
  onSaved,
  onRefused,
}: {
  at: At
  save: SaveForm
  onSaved: () => void
  onRefused: () => void
}) {
  const { control, formState, handleSubmit, setError } =
    useForm<CorrectionFields>({
      resolver: zodResolver(correctionFields, undefined, { raw: true }),
      defaultValues: { text: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      async () => {
        const result = await correctMinutesAction({
          projectId,
          minutesId: id,
          text: values.text,
        })

        if (result.status === "saved") {
          onSaved()
        } else if (result.message) {
          onRefused()
        }

        return result
      },
      ({ text }) => text?.[0] && setError("text", { message: text[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Add correction"
      busyButton="Adding…"
      onSubmit={submit}
    >
      <Controller
        name="text"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="Correction"
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

function AddCorrection({
  at,
  onReload,
}: {
  at: At
  onReload: (focusId: string) => void
}) {
  // What was refused may be out of date in the panel too.
  const wasRefused = useRef(false)

  return (
    <FormDialog
      title="Add correction"
      trigger={
        <Button id={CORRECT_ID} type="button" variant="secondary">
          Add correction
        </Button>
      }
      onClose={() => {
        if (wasRefused.current) {
          onReload(STATE_ID)
        }
      }}
    >
      {(save) => (
        <CorrectionForm
          at={at}
          save={save}
          onSaved={() => onReload(CORRECT_ID)}
          onRefused={() => {
            wasRefused.current = true
          }}
        />
      )}
    </FormDialog>
  )
}

// What can be done with the minutes now, by whoever has them open.
export function MinutesButtons({
  minutes,
  noteTakerId,
  finalize,
  saveFirst,
  onRefusedFinal,
  onReload,
}: {
  minutes: ShownMinutes
  // As it is picked now, saved or not.
  noteTakerId: string
  finalize: () => Promise<SaveResult>
  // Saves what is typed, and says when. Undefined when it could not.
  saveFirst: () => Promise<string | undefined>
  // Once the question is closed after a refusal: true when the focus was given away.
  onRefusedFinal: () => boolean
  onReload: (focusId: string) => void
}) {
  const { id, projectId, me, state, standing, form } = minutes
  const now = { state, standing, form: form.code, noteTakerId }
  const waiting = minutes.suggestions.length

  return (
    <div className="flex flex-wrap gap-2 pt-2">
      {!whyNotFinalize(now, me) && (
        <AskFirst
          trigger={<Button type="button">Finalize</Button>}
          title="Finalize these minutes?"
          consequence={[
            "The text can no longer change.",
            ...(waiting === 0 ? [] : [notUsed(waiting)]),
          ].join(" ")}
          keep="Keep the draft"
          button="Finalize"
          busyButton="Finalizing…"
          variant="default"
          onRefusedClose={onRefusedFinal}
          run={finalize}
        />
      )}
      {minutes.maySuggest && (
        <SuggestItems
          minutes={minutes}
          saveFirst={saveFirst}
          onSuggested={() => onReload(SUGGESTIONS_ID)}
          onClosed={() => onReload(SUGGEST_ID)}
        />
      )}
      {!whyNotApprove(now, me) && (
        <AskFirst
          trigger={<Button type="button">Approve</Button>}
          title="Approve these minutes?"
          keep="Not yet"
          button="Approve"
          busyButton="Approving…"
          variant="default"
          onRefusedClose={() => {
            onReload(STATE_ID)

            return false
          }}
          run={async () => {
            const result = await approveMinutesAction({
              projectId,
              minutesId: id,
            })

            if (result.status === "saved") {
              onReload(STATE_ID)
            }

            return result
          }}
        />
      )}
      {!whyNotCorrect(now, me) && (
        <AddCorrection at={minutes} onReload={onReload} />
      )}
      <Button asChild variant="outline" className="gap-2">
        <a href={minutesPdfPath(id)} download>
          <DownloadSimpleIcon aria-hidden className="size-4" />
          Export PDF
        </a>
      </Button>
    </div>
  )
}
