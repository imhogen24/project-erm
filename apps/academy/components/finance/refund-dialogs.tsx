"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useMemo, type ReactNode } from "react"
import { useForm } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { AskFirst } from "@/components/ask-first"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { ReasonForm, useFocusAfter } from "@/components/phases/change-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { PickField } from "@/components/projects/pick-field"
import { TextField } from "@/components/projects/text-field"
import { DayField } from "@/components/vouchers/voucher-forms"
import {
  PAYMENT_STATE_ID,
  refundsId,
  type WholeRefund,
} from "@/lib/finance-payments"
import { dayOf } from "@/lib/project-calendar"
import {
  markPaidBackAction,
  refundChargeAction,
  refundFeeAction,
  refundPlanAction,
  retryRefundAction,
  takeVoucherBackAction,
} from "@/lib/refund-actions"
import {
  handPaymentOptions,
  paidBackFields,
  refundFields,
  type PaidBackFields,
  type RefundFields,
} from "@/lib/refunds"
import type { SaveResult } from "@/lib/run-change"

const LOCKED =
  "The clean thesis is locked again, and the portfolio page stops being shared."

// Where the focus goes once a button is gone: to the refunds of its charge, or else to the
// state of the payment.
function useFocusOn(chargeId?: string) {
  return useFocusAfter(
    useMemo(
      () => [
        ...(chargeId === undefined ? [] : [refundsId(chargeId)]),
        PAYMENT_STATE_ID,
      ],
      [chargeId]
    )
  )
}

// A dialog that says what happens and asks why.
function TakeBack({
  title,
  line,
  button,
  trigger,
  chargeId,
  run,
}: {
  title: string
  line: string
  button: string
  trigger: ReactNode
  chargeId?: string
  run: (values: RefundFields) => Promise<SaveResult>
}) {
  const { saving, onClose } = useReadAgain(useFocusOn(chargeId))

  return (
    <FormDialog
      title={title}
      description={line}
      trigger={trigger}
      onClose={onClose}
    >
      {(save) => (
        <ReasonForm
          fields={refundFields}
          label="Reason"
          variant="destructive"
          button={button}
          busyButton="Saving…"
          run={run}
          save={saving(save)}
        />
      )}
    </FormDialog>
  )
}

export const RefundCharge = ({
  chargeId,
  amount,
  payer,
  paidOn,
}: {
  chargeId: string
  // "GHS 50".
  amount: string
  payer: string
  // Tells two charges of one person apart.
  paidOn: string
}) => (
  <TakeBack
    title={`Refund ${amount}?`}
    line={`It goes back to ${payer}, the way it was paid.`}
    button={`Refund ${amount}`}
    trigger={
      <Button
        size="sm"
        variant="secondary"
        aria-label={`Refund ${amount} to ${payer}, paid ${paidOn}`}
      >
        Refund
      </Button>
    }
    chargeId={chargeId}
    run={(values) => refundChargeAction(chargeId, values)}
  />
)

// The one button for all of a settled fee.
export function RefundWhole({ whole }: { whole: WholeRefund }) {
  const { paymentId } = whole

  if (whole.kind === "voucher") {
    return (
      <TakeBack
        title="Take the voucher back?"
        line={`The department can use it for another team. ${LOCKED}`}
        button="Take the voucher back"
        trigger={<Button variant="destructive">Take the voucher back</Button>}
        run={(values) => takeVoucherBackAction(paymentId, values)}
      />
    )
  }

  if (whole.kind === "plan") {
    const { pass, amount, payers, planAfter } = whole

    const to =
      payers.length === 1
        ? `It goes back to ${payers[0]}, the way it was paid.`
        : `It goes back to the ${payers.length} people who paid.`

    return (
      <TakeBack
        title={`Refund ${pass}, ${amount}?`}
        line={`${to} The workspace goes back to ${planAfter}.`}
        button="Refund the plan"
        trigger={<Button variant="destructive">Refund the plan</Button>}
        run={(values) => refundPlanAction(paymentId, values)}
      />
    )
  }

  const { amount, payers, design } = whole

  const to =
    payers.length === 1
      ? `It goes back to ${payers[0]}, the way it was paid.`
      : `It goes back to the ${payers.length} people who paid.`

  return (
    <TakeBack
      title={`Refund the whole fee, ${amount}?`}
      line={[
        to,
        LOCKED,
        ...(design
          ? [
              `${design} was covered by this payment and owes its own fee again.`,
            ]
          : []),
      ].join(" ")}
      button="Refund the whole fee"
      trigger={<Button variant="destructive">Refund the whole fee</Button>}
      run={(values) => refundFeeAction(paymentId, values)}
    />
  )
}

const today = () => dayOf(new Date())

function PaidBackForm({
  refundId,
  save,
}: {
  refundId: string
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } =
    useForm<PaidBackFields>({
      resolver: zodResolver(paidBackFields(today), undefined, { raw: true }),
      defaultValues: { how: "", reference: "", paidOn: "" },
    })

  const submit = handleSubmit((values) =>
    save(
      () => markPaidBackAction(refundId, values),
      (errors) => {
        for (const name of ["how", "reference", "paidOn"] as const) {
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
      button="Mark as paid back"
      busyButton="Saving…"
      onSubmit={submit}
    >
      <PickField
        control={control}
        name="how"
        label="How"
        options={handPaymentOptions}
      />
      <TextField
        required
        control={control}
        name="reference"
        label="Reference"
      />
      <DayField control={control} name="paidOn" label="Paid back on" />
    </DialogForm>
  )
}

// The two ways on from a refund that failed.
export function FailedRefundButtons({
  refundId,
  chargeId,
  amount,
  payer,
}: {
  refundId: string
  chargeId: string
  amount: string
  payer: string
}) {
  const { saving, onClose } = useReadAgain(useFocusOn(chargeId))

  return (
    <>
      <AskFirst
        trigger={
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Try again to refund ${amount} to ${payer}`}
          >
            Try again
          </Button>
        }
        title={`Refund ${amount} again?`}
        consequence={`It goes back to ${payer}, the way it was paid.`}
        keep="Not now"
        button="Try again"
        busyButton="Sending…"
        variant="default"
        run={() => retryRefundAction(refundId)}
        focusAfter={refundsId(chargeId)}
        readAgain
      />
      <FormDialog
        title={`Mark ${amount} as paid back`}
        description={`You have paid it back to ${payer} yourself.`}
        trigger={
          <Button
            size="sm"
            variant="outline"
            aria-label={`Mark ${amount} to ${payer} as paid back`}
          >
            Mark as paid back
          </Button>
        }
        onClose={onClose}
      >
        {(save) => <PaidBackForm refundId={refundId} save={saving(save)} />}
      </FormDialog>
    </>
  )
}
