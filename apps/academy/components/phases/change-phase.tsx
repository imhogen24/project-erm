"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { AskFirst } from "@/components/ask-first"
import {
  DialogField,
  DialogForm,
  type SaveForm,
} from "@/components/groups/form-dialog"
import {
  ChangeDialog,
  ReasonForm,
  useFocusAfter,
} from "@/components/phases/change-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { TickTiles } from "@/components/projects/tick-tiles"
import {
  approveChangeAction,
  askForChangeAction,
  putVersionBackAction,
  rejectChangeAction,
  withdrawChangeAction,
} from "@/lib/phase-actions"
import {
  putBackFields,
  rejectChangeFields,
  requestChangeFields,
  type RequestChangeFields,
} from "@/lib/phase-fields"
import { CHANGE_REQUEST_ID, PHASE_STATE_ID } from "@/lib/phase-page"
import { shownToolId } from "@/lib/tool-id"

type Screen = { toolId: string; name: string }

type OfPhase = { projectId: string; workbook: string }

function RequestForm({
  projectId,
  workbook,
  screens,
  save,
}: OfPhase & { screens: readonly Screen[]; save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<RequestChangeFields>({
      resolver: zodResolver(requestChangeFields, undefined, { raw: true }),
      defaultValues: { reason: "", screens: [], affectedIds: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => askForChangeAction({ projectId, workbook }, values),
      (errors) => {
        for (const field of ["reason", "screens", "affectedIds"] as const) {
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
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="What needs to change, and why?"
            field={field}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        name="screens"
        control={control}
        render={({ field: { ref, ...field }, fieldState }) => (
          <TickTiles
            label="Screens to change"
            required
            tiles={screens.map(({ toolId, name }) => ({
              value: toolId,
              name: shownToolId(toolId),
              detail: name,
            }))}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            firstRef={ref}
            error={fieldState.error}
          />
        )}
      />
      <Controller
        name="affectedIds"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            label={
              <>
                IDs it affects{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </>
            }
            error={fieldState.error}
          >
            {(props) => (
              <Input
                {...field}
                {...props}
                autoComplete="off"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

const SENT_TO_TEAM = "Reason, sent to the team"

const AFTER_ASKING = [CHANGE_REQUEST_ID, PHASE_STATE_ID]

const AFTER_PUTTING_BACK = [PHASE_STATE_ID]

// A student's button on an approved phase. Once the request is sent the button is
// gone, so the keyboard goes on to the request.
export function RequestChange({
  title,
  ...props
}: OfPhase & { title: string; screens: readonly Screen[] }) {
  const mayBeGone = useFocusAfter(AFTER_ASKING)

  return (
    <ChangeDialog
      title={`Change ${title}?`}
      trigger={<Button variant="secondary">Request a change</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => <RequestForm {...props} save={save} />}
    </ChangeDialog>
  )
}

type OfRequest = { projectId: string; requestId: string }

function ApproveForm({
  projectId,
  requestId,
  save,
}: OfRequest & { save: SaveForm }) {
  const { formState, handleSubmit } = useForm()

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Approve"
      busyButton="Approving…"
      onSubmit={handleSubmit(() =>
        save(
          () => approveChangeAction(projectId, requestId),
          () => undefined
        )
      )}
    />
  )
}

// The confirmed supervisor's two answers to a request. Both lead on to what waits
// for them.
export function DecideChange({
  title,
  ...props
}: OfRequest & { title: string }) {
  return (
    <>
      <ChangeDialog
        title={`Reopen ${title}?`}
        trigger={<Button>Approve</Button>}
      >
        {(save) => <ApproveForm {...props} save={save} />}
      </ChangeDialog>
      <ChangeDialog
        title={`Reject the change to ${title}?`}
        trigger={<Button variant="secondary">Reject</Button>}
      >
        {(save) => (
          <ReasonForm
            fields={rejectChangeFields}
            label={SENT_TO_TEAM}
            variant="destructive"
            button="Reject"
            busyButton="Rejecting…"
            run={(values) =>
              rejectChangeAction(props.projectId, props.requestId, values)
            }
            save={save}
          />
        )}
      </ChangeDialog>
    </>
  )
}

// Any student's button on a request that waits.
export function WithdrawChange({ projectId, requestId }: OfRequest) {
  return (
    <AskFirst
      trigger={<Button variant="outline">Withdraw request</Button>}
      title="Withdraw the request?"
      consequence="The phase stays approved as it is."
      keep="Keep it"
      button="Withdraw request"
      busyButton="Withdrawing…"
      run={() => withdrawChangeAction(projectId, requestId)}
      focusAfter={PHASE_STATE_ID}
      readAgain
    />
  )
}

// The confirmed supervisor's way out of a change that does not work out. The page
// then shows the version in force again, and the keyboard goes on to its state.
export function PutVersionBack({
  projectId,
  requestId,
  version,
}: OfRequest & { version: number }) {
  const mayBeGone = useFocusAfter(AFTER_PUTTING_BACK)

  return (
    <ChangeDialog
      title={`Put version ${version} back?`}
      trigger={<Button variant="secondary">Put version {version} back</Button>}
      mayBeGone={mayBeGone}
    >
      {(save) => (
        <ReasonForm
          fields={putBackFields}
          label={SENT_TO_TEAM}
          variant="destructive"
          button={`Put version ${version} back`}
          busyButton="Putting back…"
          run={(values) => putVersionBackAction(projectId, requestId, values)}
          save={save}
        />
      )}
    </ChangeDialog>
  )
}
