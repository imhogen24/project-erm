"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { Agreement } from "@/components/agreement"
import { AskFirst } from "@/components/ask-first"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import type { PayWhat } from "@/lib/closing-choice"
import { startPaymentAction } from "@/lib/closing-fee-actions"
import type { SaveResult } from "@/lib/run-change"
import { REFUNDS_PATH, TERMS_PATH } from "@/lib/website-theme"

import { useRefused } from "./pay-parts"

export const PAY_ID = "pay-closing-fee"

// Asks once, where there is nothing to choose.
export function StartPayment({
  projectId,
  fee,
  quiet = false,
}: {
  projectId: string
  // "GHS 200".
  fee: string
  quiet?: boolean
}) {
  return (
    <AskFirst
      trigger={
        <Button variant={quiet ? "secondary" : "default"}>Start payment</Button>
      }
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

// Leads to the payment page, for the person's own share or for all that is left. The
// button that was pressed keeps the focus while it is busy, so it is not `disabled`. Why a
// payment was refused stands over the page's parts (`PayParts`). Under the buttons is what a
// person agrees to by paying.
export function PayFee({
  pay: openPage,
  path,
  share,
  left,
  quiet = false,
}: {
  // Makes the page for what they pay, given the amount they read on the button.
  pay: (what: PayWhat, shown: string) => Promise<SaveResult>
  // The page the buttons are on.
  path: string
  // Their own share while it waits, where the price is split.
  share?: string
  // Undefined where there is nothing for this person to pay.
  left?: string
  // Whether another button of the page comes before these.
  quiet?: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<PayWhat>()
  const setRefused = useRefused()

  // Back in the browser shows this page as it was left, with the button still busy.
  useEffect(() => {
    const shown = ({ persisted }: PageTransitionEvent) => {
      if (persisted) {
        setBusy(undefined)
        router.refresh()
      }
    }

    window.addEventListener("pageshow", shown)

    return () => window.removeEventListener("pageshow", shown)
  }, [router])

  async function pay(what: PayWhat, shown: string) {
    if (busy) {
      return
    }

    setBusy(what)
    setRefused(undefined)

    // A lost connection throws.
    const result = await openPage(what, shown).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    if (result.status === "saved" && result.path) {
      window.location.assign(result.path)

      return
    }

    setBusy(undefined)
    setRefused(
      result.status === "refused" ? (result.message ?? NOT_SAVED) : undefined
    )

    // Shows what is left now, and takes away what was said of an earlier try.
    if (window.location.search) {
      router.replace(path)
    } else {
      router.refresh()
    }
  }

  if (left === undefined) {
    return null
  }

  const buttons = [
    ...(share === undefined
      ? []
      : [
          {
            what: "share" as const,
            label: `Pay my share, ${share}`,
            shown: share,
          },
        ]),
    {
      what: "left" as const,
      label: `Pay all that is left, ${left}`,
      shown: left,
    },
  ]

  return (
    <>
      <div className="flex min-w-0 flex-wrap gap-2">
        {buttons.map(({ what, label, shown }, place) => (
          <Button
            key={what}
            id={place === 0 ? PAY_ID : undefined}
            variant={quiet || place > 0 ? "secondary" : "default"}
            aria-disabled={busy !== undefined}
            className="aria-disabled:cursor-wait aria-disabled:opacity-50"
            onClick={() => void pay(what, shown)}
          >
            <span aria-live="polite">
              {busy === what ? "Opening the payment page…" : label}
            </span>
          </Button>
        ))}
      </div>
      <Agreement
        before="By paying you agree to the "
        first={{ text: "terms of service", href: TERMS_PATH }}
        between=" and the "
        second={{ text: "refund policy", href: REFUNDS_PATH }}
        className="w-full"
      />
    </>
  )
}
