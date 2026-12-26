"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect } from "react"
import { Controller, useForm, useWatch, type Control } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { PickField, reasonOptions } from "@/components/projects/pick-field"
import { ReasonField } from "@/components/projects/reason-field"
import { TextField } from "@/components/projects/text-field"
import { useDecided } from "@/components/supervisors/use-decided"
import {
  askForReplacementAction,
  askToStopAction,
  suggestSupervisorAction,
  withdrawReplacementAction,
} from "@/lib/project-actions"
import {
  askFieldNames,
  askFields,
  stopFields,
  suggestFields,
  teamReasons,
  type AskForm,
  type ReplacementAsker,
  type StopForm,
  type SuggestForm,
} from "@/lib/replacement-fields"

// What the team and the supervisor do on the Team page about another supervisor.
// The button that was pressed goes once it is saved, and the keyboard goes on to
// the one that took its place.
const ASK_ID = "ask-for-replacement"

const STOP_ID = "ask-to-stop"

const WITHDRAW_ID = "withdraw-replacement"

const ONCE_ASKED = [WITHDRAW_ID]

const optional = (
  <span className="font-normal text-muted-foreground">(optional)</span>
)

// One of the two alone is wrong, so once the form was sent each is checked again as
// the other changes: a message never outlives its mistake.
function useCheckedTogether(
  control: Control<AskForm> | Control<SuggestForm>,
  trigger: () => void,
  isSubmitted: boolean
) {
  // SAFETY: both forms hold the two fields, and only they are read.
  const [name, email] = useWatch({
    control: control as Control<SuggestForm>,
    name: ["name", "email"],
  })

  useEffect(() => {
    if (isSubmitted) {
      trigger()
    }
    // Not for a new `trigger`, which is made with each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, email, isSubmitted])
}

function AskFormFields({
  projectId,
  isSilent,
  silence,
  save,
}: AskProps & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError, trigger } =
    useForm<AskForm>({
      resolver: zodResolver(askFields, undefined, { raw: true }),
      defaultValues: { reason: "", details: "", name: "", email: "" },
    })

  useCheckedTogether(
    control,
    () => void trigger(["name", "email"]),
    formState.isSubmitted
  )

  const submit = handleSubmit((values) =>
    save(
      () => askForReplacementAction(projectId, values),
      (errors) => {
        for (const field of askFieldNames) {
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
      button="Send request"
      busyButton="Sending…"
      onSubmit={submit}
    >
      <PickField
        control={control}
        name="reason"
        label="Reason"
        hint={isSilent ? undefined : silence}
        options={reasonOptions(isSilent, teamReasons)}
      />
      <Controller
        name="details"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="What happened (the supervisor does not see this)"
            field={field}
            error={fieldState.error}
          />
        )}
      />
      <TextField
        control={control}
        name="name"
        label={<>Someone who could take over: Name {optional}</>}
      />
      <TextField
        control={control}
        name="email"
        label={<>Someone who could take over: Email {optional}</>}
        type="email"
      />
    </DialogForm>
  )
}

type AskProps = {
  projectId: string
  isSilent: boolean
  // Why "Does not answer" cannot be picked.
  silence: string
}

// Any student's button while the supervisor is in place and nothing was asked.
export function AskForReplacement(props: AskProps) {
  const { deciding, readAgain } = useDecided(ONCE_ASKED)

  return (
    <FormDialog
      title="Ask for a replacement"
      onClose={readAgain}
      trigger={
        <Button id={ASK_ID} variant="secondary">
          Ask for a replacement
        </Button>
      }
    >
      {(save) => <AskFormFields {...props} save={deciding(save)} />}
    </FormDialog>
  )
}

function SuggestFormFields({
  projectId,
  save,
}: {
  projectId: string
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError, trigger } =
    useForm<SuggestForm>({
      resolver: zodResolver(suggestFields, undefined, { raw: true }),
      defaultValues: { name: "", email: "" },
    })

  useCheckedTogether(
    control,
    () => void trigger(["name", "email"]),
    formState.isSubmitted
  )

  const submit = handleSubmit((values) =>
    save(
      () => suggestSupervisorAction(projectId, values),
      (errors) => {
        for (const field of ["name", "email"] as const) {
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
      button="Suggest"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <TextField required control={control} name="name" label="Name" />
      <TextField
        required
        control={control}
        name="email"
        label="Email"
        type="email"
      />
    </DialogForm>
  )
}

const ONCE_SUGGESTED = [WITHDRAW_ID, ASK_ID]

// Any student's button while somebody must be chosen. It takes the place of the
// suggestion before.
export function SuggestSupervisor({ projectId }: { projectId: string }) {
  const { deciding, readAgain } = useDecided(ONCE_SUGGESTED)

  return (
    <FormDialog
      title="Someone who could take over"
      onClose={readAgain}
      trigger={<Button variant="secondary">Suggest someone</Button>}
    >
      {(save) => (
        <SuggestFormFields projectId={projectId} save={deciding(save)} />
      )}
    </FormDialog>
  )
}

function StopFormFields({
  projectId,
  save,
}: {
  projectId: string
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } = useForm<StopForm>({
    resolver: zodResolver(stopFields, undefined, { raw: true }),
    defaultValues: { details: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => askToStopAction(projectId, values),
      ({ details }) =>
        details?.[0] && setError("details", { message: details[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Ask to stop"
      busyButton="Sending…"
      onSubmit={submit}
    >
      <Controller
        name="details"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            required={false}
            label={<>Why (the team does not see this) {optional}</>}
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
  )
}

// The supervisor's button, also while the team's request waits.
export function AskToStop({
  projectId,
  project,
}: {
  projectId: string
  project: string
}) {
  const { deciding, readAgain } = useDecided(ONCE_ASKED)

  return (
    <FormDialog
      title={`Stop supervising ${project}?`}
      onClose={readAgain}
      trigger={
        <Button id={STOP_ID} variant="secondary">
          Ask to stop
        </Button>
      }
    >
      {(save) => <StopFormFields projectId={projectId} save={deciding(save)} />}
    </FormDialog>
  )
}

// Any student's button on the team's request, or the supervisor's on their own.
export function WithdrawReplacement({
  projectId,
  replacementId,
  by,
}: {
  projectId: string
  replacementId: string
  by: ReplacementAsker
}) {
  return (
    <AskFirst
      trigger={
        <Button id={WITHDRAW_ID} variant="outline">
          Withdraw request
        </Button>
      }
      title="Withdraw the request?"
      consequence={
        by === "team"
          ? "The supervisor stays, and nobody is asked to replace them."
          : "You go on supervising this project."
      }
      keep="Keep it"
      button="Withdraw request"
      busyButton="Withdrawing…"
      run={() => withdrawReplacementAction(projectId, replacementId)}
      focusAfter={by === "team" ? ASK_ID : STOP_ID}
      readAgain
    />
  )
}
