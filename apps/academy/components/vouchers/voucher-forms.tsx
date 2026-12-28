"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { controlClass } from "@imhogen/ui/components/field-control"
import { SearchSelect } from "@imhogen/ui/components/search-select"
import { Button } from "@imhogen/ui/components/ui/button"
import { Field, FieldLabel } from "@imhogen/ui/components/ui/field"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  DialogField,
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonForm, useFocusAfter } from "@/components/phases/change-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { TextField } from "@/components/projects/text-field"
import { dayOf } from "@/lib/project-calendar"
import {
  changeLastDayAction,
  createVoucherAction,
  stopVoucherAction,
} from "@/lib/voucher-actions"
import {
  changeLastDayFields,
  stopVoucherFields,
  voucherFieldNames,
  voucherFields,
  type ChangeLastDayFields,
  type VoucherFields,
} from "@/lib/voucher-fields"
import { pesewasText, voucherAmount, VOUCHER_STATE_ID } from "@/lib/vouchers"

const today = () => dayOf(new Date())

// A day in a dialog's form.
export function DayField<Values extends FieldValues>({
  control,
  name,
  label,
}: {
  control: Control<Values>
  name: FieldPath<Values>
  label: string
}) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <DialogField required label={label} error={fieldState.error}>
          {(props) => (
            // The picker takes no ref, and a refused form gives the focus to its first
            // wrong field.
            <div
              ref={(box) =>
                field.ref(
                  box && { focus: () => box.querySelector("button")?.focus() }
                )
              }
            >
              <DatePicker
                id={props.id}
                value={field.value}
                onChange={field.onChange}
                required={props["aria-required"]}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            </div>
          )}
        </DialogField>
      )}
    />
  )
}

// What the number that is typed comes to, "-" while no voucher can be for it.
function Amount({ control }: { control: Control<VoucherFields> }) {
  const teams = useWatch({ control, name: "teams" })

  const amount = /^\d+$/.test(teams.trim())
    ? voucherAmount(Number(teams))
    : undefined

  return (
    <Field>
      <FieldLabel htmlFor="voucher-amount" className="text-sm">
        Amount
      </FieldLabel>
      <output id="voucher-amount" className="text-base tabular-nums">
        {amount === undefined ? "-" : pesewasText(amount)}
      </output>
    </Field>
  )
}

type Department = { id: string; name: string; university: string }

function VoucherForm({
  departments,
  save,
}: {
  departments: Department[]
  save: SaveForm
}) {
  // One for each time the dialog opens, so pressing Create twice makes one voucher.
  const [dialogId] = useState(() => crypto.randomUUID())

  const { control, formState, handleSubmit, setError } = useForm<VoucherFields>(
    {
      resolver: zodResolver(voucherFields(today), undefined, { raw: true }),
      defaultValues: {
        groupId: "",
        teams: "",
        paymentReference: "",
        paidOn: "",
        lastDay: "",
      },
    }
  )

  const submit = handleSubmit((values) =>
    save(
      () => createVoucherAction(dialogId, values),
      (errors) => {
        for (const name of voucherFieldNames) {
          const message = errors[name]?.[0]

          if (message) {
            setError(name, { message })
          }
        }
      }
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Create voucher"
      busyButton="Creating…"
      onSubmit={submit}
    >
      <Controller
        name="groupId"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Department" error={fieldState.error}>
            {(props) => (
              <SearchSelect
                {...field}
                id={props.id}
                options={departments.map(({ id, name, university }) => ({
                  value: id,
                  label: name,
                  name,
                  detail: university,
                }))}
                searchLabel="Search departments"
                mayType={false}
                required={props["aria-required"]}
                invalid={props["aria-invalid"]}
                describedBy={props["aria-describedby"]}
              />
            )}
          </DialogField>
        )}
      />
      <Controller
        name="teams"
        control={control}
        render={({ field, fieldState }) => (
          <DialogField required label="Teams paid for" error={fieldState.error}>
            {(props) => (
              <Input
                {...field}
                {...props}
                inputMode="numeric"
                autoComplete="off"
                className={controlClass}
              />
            )}
          </DialogField>
        )}
      />
      <Amount control={control} />
      <TextField
        control={control}
        name="paymentReference"
        label="Payment reference"
        required
      />
      <DayField control={control} name="paidOn" label="Paid on" />
      <DayField control={control} name="lastDay" label="Last day to use it" />
    </DialogForm>
  )
}

// Opens the page of the new voucher. After a lost connection nobody knows whether it
// was saved, so closing the dialog reads the list again.
export function CreateVoucher({ departments }: { departments: Department[] }) {
  const { saving, onClose } = useReadAgain()

  return (
    <FormDialog
      title="Create voucher"
      trigger={<Button>Create voucher</Button>}
      onClose={onClose}
    >
      {(save) => <VoucherForm departments={departments} save={saving(save)} />}
    </FormDialog>
  )
}

function LastDayForm({
  voucherId,
  lastDay,
  save,
}: {
  voucherId: string
  lastDay: string
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } =
    useForm<ChangeLastDayFields>({
      resolver: zodResolver(changeLastDayFields(today), undefined, {
        raw: true,
      }),
      defaultValues: { lastDay },
    })

  const submit = handleSubmit((values) =>
    save(
      () => changeLastDayAction(voucherId, values),
      ({ lastDay: wrong }) =>
        wrong?.[0] && setError("lastDay", { message: wrong[0] })
    )
  )

  return (
    <DialogForm
      busy={formState.isSubmitting}
      button="Save"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <DayField control={control} name="lastDay" label="Last day to use it" />
    </DialogForm>
  )
}

const AFTER_STOPPING = [VOUCHER_STATE_ID]

// The two buttons of a voucher that is not stopped. When they go, the keyboard goes on
// to the voucher's state.
export function VoucherButtons({
  voucherId,
  lastDay,
}: {
  voucherId: string
  lastDay: string
}) {
  const mayBeGone = useFocusAfter(AFTER_STOPPING)
  const changing = useReadAgain(mayBeGone)
  const stopping = useReadAgain(mayBeGone)

  return (
    <>
      <FormDialog
        title="Change last day"
        trigger={<Button variant="secondary">Change last day</Button>}
        onClose={changing.onClose}
      >
        {(save) => (
          <LastDayForm
            voucherId={voucherId}
            lastDay={lastDay}
            save={changing.saving(save)}
          />
        )}
      </FormDialog>
      <FormDialog
        title="Stop voucher?"
        description="No more teams can use this code. Teams that used it keep what it paid for."
        trigger={<Button variant="destructive">Stop voucher</Button>}
        onClose={stopping.onClose}
      >
        {(save) => (
          <ReasonForm
            fields={stopVoucherFields}
            label="Reason"
            variant="destructive"
            button="Stop voucher"
            busyButton="Stopping…"
            run={(values) => stopVoucherAction(voucherId, values)}
            save={stopping.saving(save)}
          />
        )}
      </FormDialog>
    </>
  )
}
