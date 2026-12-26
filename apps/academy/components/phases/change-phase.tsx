"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useEffect, useRef, type ReactNode, type Ref } from "react"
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
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonField } from "@/components/projects/reason-field"
import { focusFirstOf } from "@/lib/focus"
import {
  approveChangeAction,
  askForChangeAction,
  rejectChangeAction,
  withdrawChangeAction,
} from "@/lib/phase-actions"
import {
  rejectChangeFields,
  requestChangeFields,
  type RejectChangeFields,
  type RequestChangeFields,
} from "@/lib/phase-fields"
import { CHANGE_REQUEST_ID, PHASE_STATE_ID } from "@/lib/phase-page"
import type { SaveResult } from "@/lib/run-change"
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

// A dialog whose refusal may mean the page is out of date, such as a request
// someone else decided first: closing it reads the page again. `onSaved` runs
// once it was saved, before the page shows it.
function ChangeDialog({
  title,
  trigger,
  onSaved,
  children,
}: {
  title: string
  trigger: ReactNode
  onSaved?: () => void
  children: (save: SaveForm) => ReactNode
}) {
  const router = useRouter()
  const refused = useRef(false)

  const saving =
    (save: SaveForm): SaveForm =>
    (run, showErrors) =>
      save(async (): Promise<SaveResult> => {
        const result = await run()

        refused.current = result.status === "refused"

        if (result.status === "saved") {
          onSaved?.()
        }

        return result
      }, showErrors)

  return (
    <FormDialog
      title={title}
      trigger={trigger}
      onClose={() => refused.current && router.refresh()}
    >
      {(save) => children(saving(save))}
    </FormDialog>
  )
}

// A student's button on an approved phase. Once the request is sent the button is
// gone, so the keyboard goes on to the request.
export function RequestChange({
  title,
  ...props
}: OfPhase & { title: string; screens: readonly Screen[] }) {
  const sent = useRef(false)

  useEffect(
    () => () => {
      if (sent.current) {
        focusFirstOf([CHANGE_REQUEST_ID, PHASE_STATE_ID])
      }
    },
    []
  )

  return (
    <ChangeDialog
      title={`Change ${title}?`}
      trigger={<Button variant="secondary">Request a change</Button>}
      onSaved={() => {
        sent.current = true
      }}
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

function RejectForm({
  projectId,
  requestId,
  save,
}: OfRequest & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<RejectChangeFields>({
      resolver: zodResolver(rejectChangeFields, undefined, { raw: true }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => rejectChangeAction(projectId, requestId, values),
      ({ reason }) => reason?.[0] && setError("reason", { message: reason[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Reject"
      busyButton="Rejecting…"
      variant="destructive"
      onSubmit={submit}
    >
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <ReasonField
            label="Reason, sent to the team"
            field={field}
            error={fieldState.error}
          />
        )}
      />
    </DialogForm>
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
        {(save) => <RejectForm {...props} save={save} />}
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
