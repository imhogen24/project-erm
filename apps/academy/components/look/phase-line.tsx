import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"

export type LinePhase = {
  number: number
  name: string
  // Whether its supervisor has approved it, whether the team is in it now, or neither.
  state: "approved" | "open" | "shut"
}

const GATE = "Your supervisor approves"

// The gate between two phases. One the supervisor has opened is the only colour on the
// line.
function Gate({ isPassed, note }: { isPassed: boolean; note?: ReactNode }) {
  const Icon = isPassed ? CheckIcon : LockSimpleIcon

  return (
    <div className="relative flex min-h-11 items-center gap-4 xl:h-24 xl:w-(--gate) xl:shrink-0">
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-7 w-px xl:inset-x-0 xl:inset-y-auto xl:top-1/2 xl:left-0 xl:h-px xl:w-full",
          isPassed ? "bg-(--look-mark)" : "bg-(--look-line-strong)"
        )}
      />
      <span
        role="img"
        aria-label={GATE}
        className={cn(
          "relative ml-3 flex size-8 shrink-0 items-center justify-center rounded-full border bg-background xl:mx-auto",
          isPassed
            ? "border-(--look-mark) text-(--look-mark)"
            : "border-(--look-line-strong) text-(--look-quiet)"
        )}
      >
        <Icon
          aria-hidden
          weight={isPassed ? "bold" : "fill"}
          className="size-3.5"
        />
      </span>
      {note && (
        <>
          {/* The leader line from the gate to what is said of it. */}
          <span
            aria-hidden
            className="absolute top-16 left-1/2 hidden h-20 w-px bg-(--look-line-strong) xl:block"
          />
          <span className="look-small xl:absolute xl:top-40 xl:left-1/2 xl:w-40 xl:-translate-x-px min-[88rem]:w-44">
            {note}
          </span>
        </>
      )}
    </div>
  )
}

// The phases of a project as boxes on one line, with the supervisor's approval as the
// gate between two. From left to right on a wide screen, and downwards on a narrow one.
export function PhaseLine({
  label,
  phases,
  notes = [],
}: {
  label: string
  phases: LinePhase[]
  // What is said at a gate, the first one first.
  notes?: ReactNode[]
}) {
  return (
    <ol
      aria-label={label}
      className={cn(
        "flex flex-col [--gate:2.75rem] xl:flex-row min-[88rem]:[--gate:4rem]",
        notes.length > 0 && "xl:pb-32"
      )}
    >
      {phases.map(({ number, name, state }, index) => (
        <li
          key={number}
          className={cn(
            "flex min-w-0 flex-col xl:grow xl:flex-row",
            // Besides its gate, as wide as the first one.
            index === 0 ? "xl:basis-0" : "xl:basis-(--gate)"
          )}
        >
          {index > 0 && (
            <Gate
              isPassed={phases[index - 1]!.state === "approved"}
              note={notes[index - 1]}
            />
          )}
          <div
            className={cn(
              "flex min-h-12 min-w-0 items-center gap-4 rounded-(--look-radius) border px-5 xl:h-24 xl:flex-1 xl:flex-col xl:items-start xl:justify-center xl:gap-1 xl:px-3 min-[88rem]:px-4",
              state === "open"
                ? "border-foreground/45"
                : "border-(--look-line-strong)"
            )}
          >
            <span className="look-small tabular-nums">P{number}</span>
            <span
              className={cn(
                "text-[0.9375rem] leading-[1.3] font-medium xl:text-sm xl:leading-[1.3]",
                state === "shut" && "text-(--look-quiet)"
              )}
            >
              {name}
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}
