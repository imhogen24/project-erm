"use client"

import { useState } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { Line } from "@/components/table-line"
import { useSend } from "@/components/use-send"
import { tickReleaseAction } from "@/lib/phase-actions"

const YES = "Yes"

const NO = "No"

// Yes or No for one document of the release list, saved as it is picked. One of
// the two is always chosen: pressing the chosen one again keeps it. Someone who may
// not pick reads the answer. It is drawn for them too, so what the server refused
// stays readable once the phase was submitted meanwhile.
export function ReleaseChoice({
  projectId,
  workbook,
  item,
  deliverable,
  isChecked,
  mayTick,
}: {
  projectId: string
  workbook: string
  item: string
  deliverable: string
  isChecked: boolean
  mayTick: boolean
}) {
  const { busy, message, send } = useSend({ readAgain: true })
  // What was picked, until the page has it from the server: the answer to the save comes
  // before the page does.
  const [picked, setPicked] = useState<boolean>()
  const shown = picked ?? isChecked

  if (picked === isChecked) {
    setPicked(undefined)
  }

  async function pick(answer: string) {
    if (busy || (answer !== YES && answer !== NO)) {
      return
    }

    const next = answer === YES

    if (next === shown) {
      return
    }

    setPicked(next)

    const isSaved = await send(() =>
      tickReleaseAction({ projectId, workbook }, item, next)
    )

    if (!isSaved) {
      setPicked(undefined)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {mayTick ? (
        <SegmentedChoice
          label={`Checked by the team, ${item} ${deliverable}, required`}
          value={shown ? YES : NO}
          choices={[{ value: YES, tone: "good" }, { value: NO }]}
          onChange={(answer) => void pick(answer)}
        />
      ) : (
        <Line>{isChecked ? YES : NO}</Line>
      )}
      {message && (
        <FieldError role="alert" className="text-sm">
          {message}
        </FieldError>
      )}
    </div>
  )
}
