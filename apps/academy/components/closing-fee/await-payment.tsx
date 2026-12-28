"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

import { closingFeeMessages, type ChargeState } from "@/lib/closing-payment"

const SOON_MS = 5_000

const LATER_MS = 30_000

// Mobile Money is usually approved within a minute.
const SOON_TRIES = 12

// Says that a payment is on its way, and asks about it until it has arrived or failed.
// The page is then read again, and says so.
export function AwaitPayment({
  check,
}: {
  // Asks the server how the payment stands.
  check: () => Promise<ChargeState>
}) {
  const router = useRouter()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let isGone = false

    const askAfter = (tries: number) => {
      timer = setTimeout(
        async () => {
          // Nobody looks at it now.
          const state = document.hidden
            ? "waiting"
            : await check().catch(() => "waiting")

          if (isGone) {
            return
          }

          if (state === "waiting") {
            askAfter(tries + 1)
          } else {
            router.refresh()
          }
        },
        tries < SOON_TRIES ? SOON_MS : LATER_MS
      )
    }

    askAfter(0)

    return () => {
      isGone = true
      clearTimeout(timer)
    }
  }, [check, router])

  return (
    <p role="status" className="note-panel text-sm font-medium">
      {closingFeeMessages.checking}
    </p>
  )
}
