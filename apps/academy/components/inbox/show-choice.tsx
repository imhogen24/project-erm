"use client"

import { useRouter } from "next/navigation"
import { useOptimistic, useTransition } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { shows, type Show } from "@/lib/inbox"
import { INBOX_PATH } from "@/lib/project-paths"

export const showPath = (show: Show) =>
  show === "all" ? INBOX_PATH : `${INBOX_PATH}?show=${show}`

// Which rows the inbox lists. Each choice rewrites the address, and the page reads its
// rows from it.
export function ShowChoice({
  show,
  supervises,
}: {
  show: Show
  // To review is there only for someone who supervises.
  supervises: boolean
}) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [picked, setPicked] = useOptimistic(show)

  return (
    // Six options are too wide for a phone, so there they go on to a second line.
    <div className="flex min-w-0 flex-col items-start gap-2 [&_.segmented]:flex-wrap">
      <span aria-hidden className="text-sm font-medium">
        Show
      </span>
      <SegmentedChoice
        label="Show"
        value={shows.find(({ value }) => value === picked)!.label}
        choices={shows.flatMap(({ value, label }) =>
          value === "review" && !supervises ? [] : [{ value: label }]
        )}
        onChange={(label) => {
          const next = shows.find((each) => each.label === label)?.value

          // Empty when the chosen one is pressed again.
          if (next) {
            startTransition(() => {
              setPicked(next)
              router.replace(showPath(next), { scroll: false })
            })
          }
        }}
      />
    </div>
  )
}
