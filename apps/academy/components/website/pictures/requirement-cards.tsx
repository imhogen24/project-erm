import { FlaskIcon } from "@phosphor-icons/react/ssr"

import { reportSpecifications } from "@/lib/website-sample"

// The first requirements of the sample, a card for each: what must hold, its number with
// its unit, and the test that shows it.
export function RequirementCards() {
  return (
    <div className="flex flex-col gap-3 text-sm">
      {reportSpecifications(4).map(
        ({ id, parameter, target, unit, method }) => (
          <div
            key={id}
            className="flex flex-col gap-4 rounded-(--look-radius) bg-(--look-fill) p-5"
          >
            <div className="flex flex-col gap-1">
              <span className="text-xs tabular-nums">{id}</span>
              <span className="text-[0.9375rem] text-foreground">
                {parameter}
              </span>
            </div>
            <span className="flex flex-wrap items-baseline gap-x-2 text-2xl font-medium tracking-tight text-foreground tabular-nums">
              {target}
              {unit !== "-" && (
                <span className="text-sm font-normal tracking-normal text-muted-foreground">
                  {unit}
                </span>
              )}
            </span>
            <span className="flex items-center gap-2">
              <FlaskIcon className="size-3.5 shrink-0" />
              {method}
            </span>
          </div>
        )
      )}
    </div>
  )
}
