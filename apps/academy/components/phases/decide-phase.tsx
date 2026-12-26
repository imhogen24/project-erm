"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useRef } from "react"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { approvePhaseAction, sendBackPhaseAction } from "@/lib/phase-actions"
import {
  sendBackPhaseFields,
  type SendBackPhaseFields,
} from "@/lib/phase-fields"
import type { SaveResult } from "@/lib/run-change"

type Props = {
  projectId: string
  workbook: string
  // The submission on the page: another one is never decided.
  submissionId: string
}

function SendBackForm({
  projectId,
  workbook,
  submissionId,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<SendBackPhaseFields>({
      resolver: zodResolver(sendBackPhaseFields, undefined, { raw: true }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => sendBackPhaseAction({ projectId, workbook }, submissionId, values),
      ({ reason }) => reason?.[0] && setError("reason", { message: reason[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Send back"
      busyButton="Sending…"
      onSubmit={submit}
    >
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="What needs changing?"
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

function ApproveForm({
  projectId,
  workbook,
  submissionId,
  save,
}: Props & { save: SaveForm }) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Approve"
      busyButton="Approving…"
      onSubmit={handleSubmit(() =>
        save(
          () => approvePhaseAction({ projectId, workbook }, submissionId),
          () => undefined
        )
      )}
    />
  )
}

// The confirmed supervisor's two answers to a phase in review. Both lead on to
// the phases that wait.
export function DecidePhase({ title, ...props }: Props & { title: string }) {
  const router = useRouter()
  const refused = useRef(false)

  const deciding =
    (save: SaveForm): SaveForm =>
    (run, showErrors) =>
      save(async (): Promise<SaveResult> => {
        const result = await run()

        refused.current = result.status === "refused"

        return result
      }, showErrors)

  // What the server refused may be out of date on the page too.
  const readAgain = () => refused.current && router.refresh()

  return (
    <>
      <FormDialog
        title={`Send back ${title}`}
        onClose={readAgain}
        trigger={<Button variant="secondary">Send back</Button>}
      >
        {(save) => <SendBackForm {...props} save={deciding(save)} />}
      </FormDialog>
      <FormDialog
        title={`Approve ${title}?`}
        onClose={readAgain}
        trigger={<Button>Approve</Button>}
      >
        {(save) => <ApproveForm {...props} save={deciding(save)} />}
      </FormDialog>
    </>
  )
}
