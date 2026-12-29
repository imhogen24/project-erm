import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react/ssr"

import { cn } from "@imhogen/ui/lib/utils"
import { LookRing } from "@/components/look/ring"
import { LookScene } from "@/components/look/scene"
import { StageDrawing } from "@/components/website/scenes/stage-drawings"
import { DEMO_TRACK } from "@/lib/demo-project"
import { routes } from "@/lib/project-routes"
import { openChecks } from "@/lib/website-pictures"
import { statusLines } from "@/lib/website-sample"

export const GATE = "Your supervisor approves"

const { phases } = routes[DEMO_TRACK]

const said = statusLines()

const checks = openChecks()

const passed = checks.filter(({ problem }) => !problem).length / checks.length

// The supervisor's approval between two phases: a line with a small round gate on it. A
// gate that was opened is orange, and light runs along its line.
function Gate({ isPassed }: { isPassed: boolean }) {
  const Icon = isPassed ? CheckIcon : LockSimpleIcon

  return (
    <div className="relative h-11 w-26 lg:absolute lg:top-[calc(var(--sheet)+0.5rem)] lg:right-[calc(100%+0.375rem)] lg:h-3.5 lg:w-[calc(100%+var(--gap)-1.625rem)]">
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-1/2 w-px overflow-hidden lg:inset-x-0 lg:inset-y-auto lg:top-1/2 lg:left-0 lg:h-px lg:w-full",
          isPassed ? "bg-(--look-mark)" : "bg-(--look-line-strong)"
        )}
      />
      {isPassed && (
        <span
          aria-hidden
          className="absolute inset-x-0 top-1/2 hidden h-0.5 -translate-y-1/2 overflow-hidden motion-safe:lg:block"
        >
          <span className="passes block h-full w-1/3 bg-linear-to-r from-transparent via-foreground to-transparent opacity-70" />
        </span>
      )}
      <span
        role="img"
        aria-label={GATE}
        className={cn(
          "absolute top-1/2 left-1/2 flex size-6 -translate-1/2 items-center justify-center rounded-full border bg-background",
          isPassed
            ? "border-(--look-mark) text-(--look-mark) shadow-[0_0_1.5rem_0.25rem_var(--look-glow)]"
            : "border-(--look-line-strong)"
        )}
      >
        <Icon
          aria-hidden
          weight={isPassed ? "bold" : "fill"}
          className="size-3"
        />
      </span>
    </div>
  )
}

// How Academy works, as one project at its seven phases. From left to right on a wide
// screen, and downwards on a narrow one.
export function PhaseStrip() {
  return (
    <ol
      aria-label="The phases of a project"
      className="look-text flex flex-col [--gap:1.25rem] [--sheet:7.75rem] lg:flex-row lg:gap-(--gap) xl:[--gap:1.75rem] xl:[--sheet:11.5rem]"
    >
      {phases.map(({ number, name }, index) => {
        const isShut = index > 1

        return (
          <li key={number} className="relative min-w-0 lg:flex-1">
            {index > 0 && <Gate isPassed={index === 1} />}
            <div className="flex items-center gap-6 lg:flex-col lg:items-stretch lg:gap-2">
              <LookScene
                className={cn(
                  "w-26 shrink-0 [--draw-width:0.6px] lg:h-(--sheet) lg:w-full xl:[--draw-width:0.75px]",
                  isShut && "opacity-55"
                )}
              >
                <StageDrawing stage={index} className="h-full w-full" />
              </LookScene>
              <div>
                <LookRing
                  part={index === 0 ? 1 : isShut ? 0 : passed}
                  className="hidden lg:block"
                />
                <p className="look-small lg:mt-4">P{number}</p>
                <p
                  className={cn(
                    "text-[0.9375rem] leading-5 font-medium",
                    isShut ? "text-(--look-quiet)" : "text-foreground"
                  )}
                >
                  {name}
                </p>
                {!isShut && (
                  <p className="look-small mt-1.5">{said[index]!.text}</p>
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
