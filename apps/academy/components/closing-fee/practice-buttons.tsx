"use client"

import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { practiseAction } from "@/lib/closing-fee-actions"
import type {
  PracticeRefundResult,
  PracticeResult,
} from "@/lib/closing-payment"
import { practiseRefundAction } from "@/lib/refund-actions"
import type { SaveResult } from "@/lib/run-change"

const buttons = [
  { result: "pay", label: "Pay", variant: "default" },
  { result: "fail", label: "Fail", variant: "secondary" },
  // As Mobile Money that nobody has approved yet.
  { result: "leave", label: "Leave it", variant: "outline" },
] as const satisfies {
  result: PracticeResult
  label: string
  variant: string
}[]

const refundButtons = [
  { result: "arrive", label: "Money arrives", variant: "default" },
  { result: "fail", label: "Refund fails", variant: "secondary" },
] as const satisfies {
  result: PracticeRefundResult
  label: string
  variant: string
}[]

export const PracticeButtons = ({ reference }: { reference: string }) => (
  <Answers
    buttons={buttons}
    answer={(result) => practiseAction(reference, result)}
  />
)

export const PracticeRefundButtons = ({ reference }: { reference: string }) => (
  <Answers
    buttons={refundButtons}
    answer={(result) => practiseRefundAction(reference, result)}
  />
)

function Answers<Result extends string>({
  buttons,
  answer: send,
}: {
  buttons: readonly {
    result: Result
    label: string
    variant: "default" | "secondary" | "outline"
  }[]
  answer: (result: Result) => Promise<SaveResult>
}) {
  const [busy, setBusy] = useState<Result>()
  const [message, setMessage] = useState<string>()

  async function press(result: Result) {
    if (busy) {
      return
    }

    setBusy(result)
    setMessage(undefined)

    const answer = await send(result).catch((): SaveResult => ({
      status: "refused",
      message: NOT_SAVED,
      errors: {},
    }))

    if (answer.status === "saved" && answer.path) {
      window.location.assign(answer.path)

      return
    }

    setBusy(undefined)
    setMessage(
      (answer.status === "refused" ? answer.message : undefined) ?? NOT_SAVED
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        {buttons.map(({ result, label, variant }) => (
          <Button
            key={result}
            variant={variant}
            aria-disabled={busy !== undefined}
            className="aria-disabled:cursor-wait aria-disabled:opacity-50"
            onClick={() => void press(result)}
          >
            {busy === result ? "One moment…" : label}
          </Button>
        ))}
      </div>
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
