"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"
import { Controller, useForm } from "react-hook-form"

import { controlClass } from "@imhogen/ui/components/field-control"
import { Button } from "@imhogen/ui/components/ui/button"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Field, FieldError } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import { Textarea } from "@imhogen/ui/components/ui/textarea"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import type { SaveResult } from "@/lib/run-change"
import {
  confirmSupervisorAction,
  refuseSupervisorAction,
} from "@/lib/supervisor-actions"
import {
  confirmFields,
  refuseFields,
  type ConfirmFields,
  type RefuseFields,
} from "@/lib/supervisor-fields"
import { confirmButtonId } from "@/lib/supervisor-requests"

const STAFF_ERROR_ID = "is-on-staff-error"

type Asks = { title: boolean; isOnStaff: boolean }

type FormProps = { requestId: string; save: SaveForm }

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
      {asks.isOnStaff && (
        <Controller
          name="isOnStaff"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <label className="tile-choice items-center p-3 text-sm font-medium text-foreground">
                <Checkbox
                  ref={field.ref}
                  className="border-foreground/40"
                  checked={field.value}
                  onCheckedChange={(checked) =>
                    field.onChange(checked === true)
                  }
                  onBlur={field.onBlur}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={
                    fieldState.invalid ? STAFF_ERROR_ID : undefined
                  }
                />
                This person is on the department&apos;s staff
              </label>
              {fieldState.error && (
                <FieldError
                  id={STAFF_ERROR_ID}
                  className="text-sm"
                  errors={[fieldState.error]}
                />
              )}
            </Field>
          )}
        />
      )}
    </DialogForm>
  )
}

function RefuseForm({ requestId, save }: FormProps) {
  const { control, formState, handleSubmit } = useForm<RefuseFields>({
    resolver: zodResolver(refuseFields, undefined, { raw: true }),
    defaultValues: { reason: "" },
  })

  const submit = handleSubmit((values) =>
    save(
      () => refuseSupervisorAction(requestId, values),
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
  const router = useRouter()
  const decided = useRef(false)
  const refused = useRef(false)

  // After the dialog has let go of the focus, hence the wait.
  useEffect(
    () => () => {
      if (!decided.current) {
        return
      }

      setTimeout(() => {
        // Somewhere else by now: leave the person where they are.
        if (document.activeElement !== document.body) {
          return
        }

        focusAfter
          .map((id) => document.getElementById(id))
          .find((element) => element !== null)
          ?.focus()
      })
    },
    [focusAfter]
  )

  const deciding =
    (save: SaveForm): SaveForm =>
    (run, showErrors) =>
      save(async (): Promise<SaveResult> => {
        decided.current = true

        const result = await run()

        refused.current = result.status === "refused"

        return result
      }, showErrors)

  // What the server refused may be out of date on the page too, such as a
  // request someone else decided first.
  function readAgain() {
    if (refused.current) {
      refused.current = false
      router.refresh()
    }
  }

  return (
    <div className="flex gap-2 @xl:flex-col">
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
        {(save) => <RefuseForm requestId={requestId} save={deciding(save)} />}
      </FormDialog>
    </div>
  )
}
