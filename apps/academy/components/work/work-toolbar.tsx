"use client"

import { useRouter } from "next/navigation"
import { startTransition, useOptimistic } from "react"

import { Filter } from "@/components/minutes/minutes-tasks"
import { workPath } from "@/lib/project-paths"
import {
  workQuery,
  workShows,
  workViews,
  workWhoses,
  type WorkChoices,
} from "@/lib/work-choices"

// The choices of the page Work, which its address keeps. A choice shows at once, and
// the next one picked before the page has followed adds to it.
export function WorkToolbar({
  projectId,
  choices,
  asksWhose,
}: {
  projectId: string
  choices: WorkChoices
  asksWhose: boolean
}) {
  const router = useRouter()
  const [shown, setShown] = useOptimistic(choices)

  const pick = (change: Partial<WorkChoices>) => {
    const next = { ...shown, ...change }

    startTransition(() => {
      setShown(next)
      router.replace(`${workPath(projectId)}${workQuery(next)}`, {
        scroll: false,
      })
    })
  }

  return (
    <div className="flex flex-wrap gap-x-6 gap-y-4">
      <Filter
        label="View"
        value={shown.view}
        options={workViews}
        onPick={(view) => pick({ view })}
      />
      {shown.view === "List" && (
        <Filter
          label="Show"
          value={shown.show}
          options={workShows}
          onPick={(show) => pick({ show })}
        />
      )}
      {shown.view === "List" && asksWhose && (
        <Filter
          label="Whose"
          value={shown.whose}
          options={workWhoses}
          onPick={(whose) => pick({ whose })}
        />
      )}
    </div>
  )
}
