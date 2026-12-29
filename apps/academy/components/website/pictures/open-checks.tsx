import { CheckCircleIcon, XCircleIcon } from "@phosphor-icons/react/ssr"

import { openChecks } from "@/lib/website-pictures"

// The checks of the sample's open phase as a list, the failed one last: what was found,
// and for the failed one against what is needed.
export function OpenChecks() {
  return (
    <div className="flex flex-col gap-5 pr-(--look-pad) text-sm">
      {openChecks().map(({ id, check, found, needed, problem }) => {
        const Icon = problem ? XCircleIcon : CheckCircleIcon

        return (
          <div key={id} className="flex gap-3">
            <Icon
              weight="fill"
              className={
                problem
                  ? "mt-0.5 size-4 shrink-0 text-destructive"
                  : "mt-0.5 size-4 shrink-0"
              }
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[0.9375rem] text-foreground">{check}</span>
              <span>
                {problem
                  ? `Found ${found}, needed ${needed}. ${problem}`
                  : found}
              </span>
            </span>
            <span className={problem ? "text-destructive" : undefined}>
              {problem ? "Failed" : "Passed"}
            </span>
          </div>
        )
      })}
    </div>
  )
}
