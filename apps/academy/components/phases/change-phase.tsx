"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import type { Ref } from "react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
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
import { shownToolId, toolTitle } from "@/lib/tool-id"

type Screen = { toolId: string; name: string }

const SCREENS_LABEL = "Screens to change"

const SCREENS_ERROR_ID = "change-screens-error"

const SCREENS_REQUIRED_ID = "change-screens-required"

// The screens of the phase, ticked one by one.
function ScreenTiles({
  screens,
  value,
  onChange,
  onBlur,
  firstRef,
  error,
}: {
  screens: readonly Screen[]
  value: string[]
  onChange: (value: string[]) => void
  onBlur: () => void
  firstRef: Ref<HTMLButtonElement>
  error?: { message?: string }
}) {
  return (
    <Field data-invalid={error !== undefined}>
      <span aria-hidden className="text-sm font-medium">
        {SCREENS_LABEL}
      </span>
      <span id={SCREENS_REQUIRED_ID} hidden>
        Required
      </span>
      <div
        role="group"
        aria-label={SCREENS_LABEL}
        aria-describedby={
          error
            ? `${SCREENS_REQUIRED_ID} ${SCREENS_ERROR_ID}`
            : SCREENS_REQUIRED_ID
        }
        className="grid gap-2"
      >
        {screens.map(({ toolId, name }, index) => (
          <label key={toolId} className="tile-choice items-center p-3">
            <Checkbox
              ref={index === 0 ? firstRef : undefined}
              className="border-foreground/40"
              aria-label={toolTitle({ toolId, name })}
              aria-invalid={error !== undefined}
              checked={value.includes(toolId)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...value, toolId]
                    : value.filter((each) => each !== toolId)
                )
              }
              onBlur={onBlur}
            />
            <span className="flex min-w-0 gap-2 text-sm">
              <span className="font-semibold">{shownToolId(toolId)}</span>
              <span className="text-muted-foreground">{name}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <FieldError
          id={SCREENS_ERROR_ID}
          className="text-sm"
          errors={[error]}
        />
      )}
    </Field>
  )
}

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
          <ScreenTiles
            screens={screens}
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
