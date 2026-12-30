"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { LookDock } from "@/components/look/dock"
import { ReasonField } from "@/components/projects/reason-field"
import { useSend } from "@/components/use-send"
import {
  agreeCalendarAction,
  reopenCalendarAction,
  sendBackCalendarAction,
} from "@/lib/project-actions"
import { sendBackFields, type SendBackFields } from "@/lib/project-fields"

type Props = {
  projectId: string
  // The calendar on the page: another one is never decided.
  seen: { calendarId: string; revision: number }
}

function SendBackDialogForm({
  projectId,
  seen,
  save,
}: Props & { save: SaveForm }) {
  const { control, formState, handleSubmit, setError } =
    useForm<SendBackFields>({
      resolver: zodResolver(sendBackFields, undefined, { raw: true }),
      defaultValues: { reason: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => sendBackCalendarAction(projectId, seen, values),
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

// The supervisor's two answers to a proposed calendar.
export function DecideCalendar(props: Props) {
  const { busy, message, send } = useSend()

  const agree = () =>
    void send(() => agreeCalendarAction(props.projectId, props.seen))

  return (
    <LookDock refusal={message}>
      <FormDialog
        title="Send back the calendar"
        trigger={
          <Button variant="secondary" disabled={busy}>
            Send back
          </Button>
        }
      >
        {(save) => <SendBackDialogForm {...props} save={save} />}
      </FormDialog>
      <Button disabled={busy} onClick={agree}>
        {busy ? "Agreeing…" : "Agree"}
      </Button>
    </LookDock>
  )
}

// The leader's way back into a calendar that is proposed or agreed.
export function ChangeCalendar({ projectId, seen }: Props) {
  const { busy, message, send } = useSend()

  const reopen = () => void send(() => reopenCalendarAction(projectId, seen))

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        disabled={busy}
        onClick={reopen}
        className="w-fit"
      >
        Change
      </Button>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
