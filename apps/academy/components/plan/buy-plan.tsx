"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useRef } from "react"
import { useForm, useWatch } from "react-hook-form"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookMessage } from "@/components/look/message"
import { PickOne } from "@/components/closing-fee/choose-payment"
import { PAY_ID } from "@/components/closing-fee/pay-buttons"
import {
  DialogForm,
  FormDialog,
  type SaveForm,
} from "@/components/groups/form-dialog"
import { useReadAgain } from "@/components/phases/use-read-again"
import { payingWayNames, payingWays } from "@/lib/closing-choice"
import { pesewasText } from "@/lib/closing-payment"
import { splitText } from "@/lib/closing-shares"
import { changePurchaseAction, startPurchaseAction } from "@/lib/plan-actions"
import { planChoice, type PlanChoice, type PlanOffer } from "@/lib/plan-page"
import type { SaveResult } from "@/lib/run-change"

type Asked = {
  offer: PlanOffer
  // How many there are to split the price, when there are two or more.
  students?: number
  // Set for a purchase that has this plan already.
  chosen?: PlanChoice
}

function PlanForm({
  offer: { lengths, losing },
  students,
  chosen,
  run,
  save,
}: Asked & {
  run: (choice: PlanChoice) => Promise<SaveResult>
  save: SaveForm
}) {
  const { control, formState, handleSubmit, setError } = useForm<PlanChoice>({
    resolver: zodResolver(planChoice),
    // Nothing is picked for the person. What is not asked has only one answer.
    defaultValues: {
      weeks: chosen?.weeks,
      how: students ? chosen?.how : "one",
    },
  })

  const weeks: string | undefined = useWatch({ control, name: "weeks" })
  const picked = lengths.find((each) => `${each.weeks}` === weeks)

  const submit = handleSubmit((values) =>
    save(
      () => run(values),
      (errors) => {
        for (const field of ["weeks", "how"] as const) {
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
      button="Continue"
      busyButton="Saving…"
      onSubmit={submit}
    >
      {losing && <LookMessage role="note">{losing}</LookMessage>}
      <PickOne
        control={control}
        name="weeks"
        label="How long?"
        options={lengths.map((each) => ({
          value: `${each.weeks}`,
          name: `${each.weeks} weeks`,
          detail: pesewasText(each.price),
        }))}
        note={picked && `Until ${picked.until}`}
      />
      {students && (
        <PickOne
          control={control}
          name="how"
          label="How do you pay?"
          options={payingWays.map((value) => ({
            value,
            name: payingWayNames[value],
            // Known once it is known for how long.
            detail:
              value === "split" && picked
                ? splitText(students, picked.price)
                : undefined,
          }))}
        />
      )}
    </DialogForm>
  )
}

// A button that opens the dialog of one plan, to start its purchase or, with `purchaseId`,
// to change the one that was started. Once that takes the button away, the focus goes on
// to Pay.
export function BuyPlan({
  workspaceId,
  purchaseId,
  label,
  isMain = false,
  isSmall = isMain,
  startsOpen = false,
  ...asked
}: Asked & {
  workspaceId: string
  purchaseId?: string
  // What the button says, such as "Add weeks".
  label: string
  isMain?: boolean
  // Among other things, and not in a row of buttons.
  isSmall?: boolean
  // For somebody who chose this plan as they signed up.
  startsOpen?: boolean
}) {
  const mayBeGone = useRef(false)

  // Somebody else may have started a purchase first, and the page then shows it.
  const { saving, onClose } = useReadAgain(() => {
    mayBeGone.current = true
  })

  // Only the first time: read again, the page does not open the dialog once more.
  useEffect(() => {
    if (startsOpen) {
      window.history.replaceState(null, "", window.location.pathname)
    }
  }, [startsOpen])

  // After the dialog has let go of the focus, hence the wait.
  useEffect(
    () => () => {
      if (mayBeGone.current) {
        setTimeout(() => document.getElementById(PAY_ID)?.focus())
      }
    },
    []
  )

  function run(choice: PlanChoice) {
    const { plan } = asked.offer

    return purchaseId === undefined
      ? startPurchaseAction(workspaceId, plan, choice)
      : changePurchaseAction(workspaceId, purchaseId, plan, choice)
  }

  return (
    <FormDialog
      trigger={
        <Button
          size={isSmall ? "sm" : undefined}
          variant={isMain ? "default" : "secondary"}
        >
          {label}
        </Button>
      }
      title={`Buy ${asked.offer.name}`}
      startsOpen={startsOpen}
      onClose={onClose}
    >
      {(save) => <PlanForm {...asked} run={run} save={saving(save)} />}
    </FormDialog>
  )
}
