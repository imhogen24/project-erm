"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { remembering } from "@/components/reviews/just-decided"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { ReasonField } from "@/components/projects/reason-field"
import { TickTiles } from "@/components/projects/tick-tiles"
import {
  approvePhaseAction,
  openThesisOnlyAction,
  sendBackPhaseAction,
} from "@/lib/phase-actions"
import {
  sendBackPhaseFields,
  thesisOnlyFields,
  type SendBackPhaseFields,
  type ThesisOnlyFields,
} from "@/lib/phase-fields"
import { OFF_REASONS_ID } from "@/lib/phase-page"
import { usedUpNames, usedUpThings } from "@/lib/phase-results"

type Props = {
  projectId: string
  workbook: string
  // The submission on the page: another one is never decided.
  submissionId: string
  // The phase, such as "P1 Brief and specifications".
  title: string
}

function SendBackForm({
  projectId,
  workbook,
  submissionId,
  title,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<SendBackPhaseFields>({
      resolver: zodResolver(sendBackPhaseFields, undefined, { raw: true }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () =>
        remembering({ projectId, workbook, title, decision: "sent_back" }, () =>
          sendBackPhaseAction({ projectId, workbook }, submissionId, values)
        ),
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
  title,
  isFinal,
  save,
}: Props & { isFinal: boolean; save: SaveForm }) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={isFinal ? "Give final approval" : "Approve"}
      busyButton="Approving…"
      onSubmit={handleSubmit(() =>
        save(
          () =>
            remembering(
              { projectId, workbook, title, decision: "approved" },
              () => approvePhaseAction({ projectId, workbook }, submissionId)
            ),
          () => undefined
        )
      )}
    />
  )
}

const usedUpTiles = usedUpThings.map((value) => ({
  value,
  name: usedUpNames[value],
}))

function ThesisOnlyForm({
  projectId,
  workbook,
  submissionId,
  title,
  asksUsedUp,
  save,
}: Props & { asksUsedUp: boolean; save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<ThesisOnlyFields>({
      resolver: zodResolver(thesisOnlyFields({ asksUsedUp }), undefined, {
        raw: true,
      }),
      defaultValues: { usedUp: [], reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () =>
        remembering(
          { projectId, workbook, title, decision: "thesis_only" },
          () =>
            openThesisOnlyAction({ projectId, workbook }, submissionId, values)
        ),
      (errors) => {
        for (const field of ["usedUp", "reason"] as const) {
          const message = errors[field]?.[0]

          if (message) {
            setError(field, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Open thesis"
      busyButton="Opening…"
      onSubmit={submit}
    >
      {asksUsedUp && (
        <Controller
          name="usedUp"
          control={control}
          render={({ field: { ref, ...field }, fieldState }) => (
            <TickTiles
              {...field}
              label="What has run out?"
              required
              tiles={usedUpTiles}
              firstRef={ref}
              error={fieldState.error}
            />
          )}
        />
      )}
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="Why, sent to the team"
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

// The confirmed supervisor's answers to a phase in review: Send back, and the ways to
// approve it that its result allows. All lead on to the phases that wait.
export function DecidePhase({
  mayApprove,
  isFinal = false,
  thesisOnly,
  isBlockedByMinutes = false,
  ...props
}: Props & {
  mayApprove: boolean
  isFinal?: boolean
  // Left out without a bad result.
  thesisOnly?: { asksUsedUp: boolean }
  // True while required review minutes are missing: both approval buttons are off,
  // while Send back still works.
  isBlockedByMinutes?: boolean
}) {
  const { title } = props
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
      {thesisOnly && (
        <FormDialog
          title={`Open only the thesis after ${title}?`}
          onClose={onClose}
          trigger={
            <Button
              variant={mayApprove ? "secondary" : "default"}
              disabled={isBlockedByMinutes}
              aria-describedby={isBlockedByMinutes ? OFF_REASONS_ID : undefined}
            >
              Open thesis only
            </Button>
          }
        >
          {(save) => (
            <ThesisOnlyForm
              {...props}
              asksUsedUp={thesisOnly.asksUsedUp}
              save={saving(save)}
            />
          )}
        </FormDialog>
      )}
      {mayApprove && (
        <FormDialog
          title={
            isFinal ? `Give ${title} its final approval?` : `Approve ${title}?`
          }
          description={
            isFinal
              ? "This finishes the project. Nothing in it can be changed afterwards."
              : undefined
          }
          onClose={onClose}
          trigger={
            <Button
              disabled={isBlockedByMinutes}
              aria-describedby={isBlockedByMinutes ? OFF_REASONS_ID : undefined}
            >
              {isFinal ? "Give final approval" : "Approve"}
            </Button>
          }
        >
          {(save) => (
            <ApproveForm {...props} isFinal={isFinal} save={saving(save)} />
          )}
        </FormDialog>
      )}
    </>
  )
}
