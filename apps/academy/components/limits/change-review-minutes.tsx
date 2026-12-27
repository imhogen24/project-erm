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
import {
  reviewMinutesSettingFields,
  type ReviewMinutesSettingFields,
} from "@/lib/minutes/review-minutes"
import { changeReviewMinutesSettingAction } from "@/lib/phase-actions"

type Props = {
  projectId: string
  // What it is set to now.
  required: boolean
  workspaceName: string
}

function ReviewMinutesSettingForm({
  projectId,
  required,
  save,
}: Pick<Props, "projectId" | "required"> & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<ReviewMinutesSettingFields>({
      resolver: zodResolver(reviewMinutesSettingFields, undefined, {
        raw: true,
      }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => changeReviewMinutesSettingAction(projectId, !required, values),
      ({ reason }) => {
        if (reason?.[0]) {
          setError("reason", { message: reason[0] })
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={required ? "Stop requiring" : "Require"}
      busyButton="Saving…"
      onSubmit={submit}
    >
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="Why, sent to the teams"
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

// Switches whether finished review minutes are required before a phase is approved,
// across every project in the workspace.
export function ChangeReviewMinutes({
  projectId,
  required,
  workspaceName,
}: Props) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      title={
        required
          ? "Stop requiring review minutes?"
          : "Require finished review minutes?"
      }
      description={`This applies to every project in ${workspaceName}.`}
      onClose={onClose}
      trigger={
        <Button
          variant="secondary"
          aria-label="Change finished review minutes rule"
        >
          Change
        </Button>
      }
    >
      {(save) => (
        <ReviewMinutesSettingForm
          projectId={projectId}
          required={required}
          save={saving(save)}
        />
      )}
    </FormDialog>
  )
}
