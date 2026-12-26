"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { ReasonField } from "@/components/projects/reason-field"
import { approvePhaseAction, sendBackPhaseAction } from "@/lib/phase-actions"
import {
  sendBackPhaseFields,
  type SendBackPhaseFields,
} from "@/lib/phase-fields"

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
  // What the server refused may be out of date on the page too.
  const { saving, onClose } = useReadAgain()

  return (
    <>
      <FormDialog
        title={`Send back ${title}`}
        onClose={onClose}
        trigger={<Button variant="secondary">Send back</Button>}
      >
        {(save) => <SendBackForm {...props} save={saving(save)} />}
      </FormDialog>
      <FormDialog
        title={`Approve ${title}?`}
        onClose={onClose}
        trigger={<Button>Approve</Button>}
      >
        {(save) => <ApproveForm {...props} save={saving(save)} />}
      </FormDialog>
    </>
  )
}
