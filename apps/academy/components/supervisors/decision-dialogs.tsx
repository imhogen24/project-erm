"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { StaffTick } from "@/components/supervisors/staff-tick"
import { useDecided } from "@/components/supervisors/use-decided"
import {
  confirmSupervisorAction,
  refuseReplacementAction,
  refuseSupervisorAction,
} from "@/lib/supervisor-actions"
import type { SaveResult } from "@/lib/run-change"
import {
  confirmFields,
  refuseFields,
  type ConfirmFields,
  type RefuseFields,
} from "@/lib/supervisor-fields"
import { confirmButtonId } from "@/lib/supervisor-requests"

type Asks = { title: boolean; isOnStaff: boolean }

type FormProps = { requestId: string; save: SaveForm }

type Refuse = (values: RefuseFields) => Promise<SaveResult>

function ConfirmForm({
  requestId,
  titleLabel,
  asks,
  save,
}: FormProps & { titleLabel: string; asks: Asks }) {
  const { control, formState, handleSubmit } = useForm<ConfirmFields>({
    resolver: zodResolver(confirmFields(asks), undefined, { raw: true }),
    defaultValues: { title: "", isOnStaff: false },
  })

  // What the server refuses here speaks for the whole form.
  const submit = handleSubmit((values) =>
    save(
      () => confirmSupervisorAction(requestId, values),
      () => undefined
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button={asks.title ? "Confirm and add to the list" : "Confirm"}
      busyButton="Confirming…"
      onSubmit={submit}
    >
      {asks.title && (
        <Controller
          name="title"
          control={control}
          render={({ field, fieldState }) => (
            <DialogField required label={titleLabel} error={fieldState.error}>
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
      )}
      {asks.isOnStaff && <StaffTick control={control} name="isOnStaff" />}
    </DialogForm>
  )
}

function RefuseForm({ refuse, save }: { refuse: Refuse; save: SaveForm }) {
  const { control, formState, handleSubmit } = useForm<RefuseFields>({
    resolver: zodResolver(refuseFields, undefined, { raw: true }),
    defaultValues: { reason: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => refuse(values),
      () => undefined
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Refuse"
      busyButton="Refusing…"
      variant="destructive"
      onSubmit={submit}
    >
      <Controller
        name="reason"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField
            required
            label="Reason, sent to the team"
            error={fieldState.error}
          >
            {(props) => (
              <Textarea
                {...field}
                {...props}
                className="min-h-24 text-base md:text-base"
              />
            )}
          </DialogField>
        )}
      />
    </DialogForm>
  )
}

// The two buttons of a waiting request, each asking in a dialog first. A
// request that is decided leaves its box with the button that had the focus, so
// focus goes on to the first of `focusAfter` still on the page.
export function DecisionButtons({
  requestId,
  supervisor,
  titleLabel,
  asks,
  focusAfter,
}: {
  requestId: string
  supervisor: string
  titleLabel: string
  asks: Asks
  focusAfter: string[]
}) {
  const { deciding, readAgain } = useDecided(focusAfter)

  return (
    <div className="flex flex-wrap gap-2 @xl:flex-col">
      <FormDialog
        title={`Confirm ${supervisor}?`}
        onClose={readAgain}
        trigger={
          <Button
            id={confirmButtonId(requestId)}
            aria-label={`Confirm ${supervisor}`}
          >
            Confirm
          </Button>
        }
      >
        {(save) => (
          <ConfirmForm
            requestId={requestId}
            titleLabel={titleLabel}
            asks={asks}
            save={deciding(save)}
          />
        )}
      </FormDialog>
      <FormDialog
        title={`Refuse ${supervisor}?`}
        onClose={readAgain}
        trigger={
          <Button variant="secondary" aria-label={`Refuse ${supervisor}`}>
            Refuse
          </Button>
        }
      >
        {(save) => (
          <RefuseForm
            refuse={(values) => refuseSupervisorAction(requestId, values)}
            save={deciding(save)}
          />
        )}
      </FormDialog>
    </div>
  )
}

// The second button of a team's request for another supervisor: the one of now
// stays, and the team reads why.
export function RefuseReplacement({
  projectId,
  replacementId,
  supervisor,
  focusAfter,
}: {
  projectId: string
  replacementId: string
  supervisor: string
  focusAfter: string[]
}) {
  const { deciding, readAgain } = useDecided(focusAfter)

  return (
    <FormDialog
      title={`Keep ${supervisor}?`}
      onClose={readAgain}
      trigger={
        <Button
          variant="secondary"
          aria-label={`Refuse to replace ${supervisor}`}
        >
          Refuse
        </Button>
      }
    >
      {(save) => (
        <RefuseForm
          refuse={(values) =>
            refuseReplacementAction(projectId, replacementId, values)
          }
          save={deciding(save)}
        />
      )}
    </FormDialog>
  )
}
