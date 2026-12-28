"use client"

import { useState } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { practiseAction } from "@/lib/closing-fee-actions"
import type { PracticeResult } from "@/lib/closing-payment"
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

export function PracticeButtons({ reference }: { reference: string }) {
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function press(result: PracticeResult) {
    if (isBusy) {
      return
    }

    setIsBusy(true)
    setMessage(undefined)

    const answer = await practiseAction(reference, result).catch(
      (): SaveResult => ({ status: "refused", message: NOT_SAVED, errors: {} })
    )

    if (answer.status === "saved" && answer.path) {
      window.location.assign(answer.path)

      return
    }

    setIsBusy(false)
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
            aria-disabled={isBusy}
            className="aria-disabled:cursor-wait aria-disabled:opacity-50"
            onClick={() => void press(result)}
          >
            {label}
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
