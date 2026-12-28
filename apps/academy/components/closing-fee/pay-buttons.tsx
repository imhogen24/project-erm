"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { AskFirst } from "@/components/ask-first"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { payFeeAction, startPaymentAction } from "@/lib/closing-fee-actions"
import { closingFeePath } from "@/lib/project-paths"
import type { SaveResult } from "@/lib/run-change"

const PAY_ID = "pay-closing-fee"

export function StartPayment({
  projectId,
  fee,
}: {
  projectId: string
  // "GHS 200".
  fee: string
}) {
  return (
    <AskFirst
      trigger={<Button>Start payment</Button>}
      title={`Start the payment of ${fee}?`}
      consequence="Any student on the team can then pay it."
      keep="Not now"
      button="Start payment"
      busyButton="Starting…"
      variant="default"
      run={() => startPaymentAction(projectId)}
      focusAfter={PAY_ID}
      readAgain
    />
  )
}

// Leads to the payment page for all that is left. The button keeps the focus while it is
// busy, so it is not `disabled`. A refusal stays after the button is gone, such as when
// somebody else has just paid.
export function PayFee({
  projectId,
  left,
}: {
  projectId: string
  // Undefined where there is nothing for this person to pay.
  left?: string
}) {
  const router = useRouter()
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  // Back in the browser shows this page as it was left, with the button still busy.
  useEffect(() => {
    const shown = ({ persisted }: PageTransitionEvent) => {
      if (persisted) {
        setIsBusy(false)
        router.refresh()
      }
    }

    window.addEventListener("pageshow", shown)

    return () => window.removeEventListener("pageshow", shown)
  }, [router])

  async function pay() {
    if (isBusy) {
      return
    }

    setIsBusy(true)
    setMessage(undefined)

    // A lost connection throws.
    const result = await payFeeAction(projectId).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    if (result.status === "saved" && result.path) {
      window.location.assign(result.path)

      return
    }

    setIsBusy(false)
    setMessage(
      result.status === "refused" ? (result.message ?? NOT_SAVED) : undefined
    )

    // Shows what is left now, and takes away what was said of an earlier try.
    if (window.location.search) {
      router.replace(closingFeePath(projectId))
    } else {
      router.refresh()
    }
  }

  if (left === undefined && !message) {
    return null
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {left !== undefined && (
        <Button
          id={PAY_ID}
          aria-disabled={isBusy}
          className="self-start aria-disabled:cursor-wait aria-disabled:opacity-50 @2xl:self-end"
          onClick={() => void pay()}
        >
          <span aria-live="polite">
            {isBusy
              ? "Opening the payment page…"
              : `Pay all that is left, ${left}`}
          </span>
        </Button>
      )}
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
