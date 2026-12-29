import { CheckIcon } from "@phosphor-icons/react/ssr"

import { cn } from "@imhogen/ui/lib/utils"
import type { Pictures } from "@/lib/website-pictures"

const WINNER = "Winner"

const COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] gap-x-3 md:grid-cols-[minmax(0,1fr)_repeat(3,5.5rem)] md:gap-x-6"

// The three concepts of the sample by their weighted totals, the winner first, and under
// them what each criterion gave. The totals are the large numbers: they decide.
export function ConceptScores({
  scores: { concepts, criteria },
}: {
  scores: Pictures["scores"]
}) {
  return (
    <div className="flex flex-col gap-8 pr-(--look-pad) text-sm">
      <div className="flex flex-col gap-5">
        {concepts.map(({ id, name, total, outcome }) => (
          <div
            key={id}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-4 md:grid-cols-[7rem_minmax(0,1fr)]"
          >
            <span
              className={cn(
                "text-3xl font-medium tracking-tight tabular-nums md:text-[2.75rem] md:leading-none",
                outcome === WINNER && "text-foreground"
              )}
            >
              {total}
            </span>
            <span className="flex flex-col gap-x-6 gap-y-1 md:flex-row md:items-baseline md:justify-between">
              <span
                className={cn(
                  "text-[0.9375rem]",
                  outcome === WINNER && "text-foreground"
                )}
              >
                <span className="mr-2 text-muted-foreground">{id}</span>
                {name}
              </span>
              {outcome === WINNER && (
                <span className="flex items-center gap-1.5 font-medium whitespace-nowrap text-foreground">
                  <CheckIcon weight="bold" className="size-3.5 text-primary" />
                  {outcome}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 border-t border-(--look-piece-line) pt-6">
        <div className={cn(COLUMNS, "text-[0.8125rem]")}>
          <span>Weighted Pugh matrix</span>
          {concepts.map(({ id }) => (
            <span key={id}>{id}</span>
          ))}
        </div>
        {criteria.map(({ row, criterion, weight, scores }) => (
          <div key={row} className={COLUMNS}>
            <span className="text-foreground">
              {criterion}
              <span className="ml-2 whitespace-nowrap text-muted-foreground tabular-nums">
                {weight}
              </span>
            </span>
            {scores.map(({ id, weighted }) => (
              <span key={id} className="tabular-nums">
                {weighted}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
