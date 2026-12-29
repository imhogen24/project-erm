import type { CSSProperties } from "react"

import { LookCell, LookFrame } from "@/components/look/frame"
import { ComingSoon } from "@/components/website/coming-soon"
import { GATE } from "@/components/website/scenes/phase-strip"
import { routes } from "@/lib/project-routes"
import { comingSoon, routeCells } from "@/lib/website"

// A route's phases as stations on one line. Every route has the same places for P1 to P8,
// so it shows which phases one leaves out. On a narrow screen the line runs downwards.
function Lane({
  name,
  phases,
}: {
  name: string
  phases: readonly { number: number; name: string }[]
}) {
  return (
    <ol
      aria-label={`Phases of ${name}`}
      className="flex min-w-0 flex-col lg:grid lg:flex-1 lg:grid-cols-8"
    >
      {phases.map((phase, index) => (
        <li
          key={phase.number}
          className="route-stop relative"
          // SAFETY: React hands a custom property to the DOM untouched.
          style={
            {
              "--at": phase.number,
              "--far": phase.number - (phases[index - 1]?.number ?? 0),
            } as CSSProperties
          }
        >
          {index > 0 && (
            <span role="img" aria-label={GATE} className="route-gate" />
          )}
          <span aria-hidden className="route-ring" />
          <p className="look-small flex gap-2 pl-7 lg:block lg:pt-7 lg:pr-3 lg:pl-0">
            <span className="w-5 shrink-0 text-foreground lg:block">
              P{phase.number}
            </span>{" "}
            {phase.name}
          </p>
        </li>
      ))}
    </ol>
  )
}

// The four routes under each other on one scale of phase numbers. The last row says so
// while no team can reach the end of one.
export function RouteLanes() {
  return (
    <LookFrame>
      {routeCells().map(
        ({ track, name, isFor, phases, leavesOut, isComing }) => (
          <LookCell
            key={track}
            className="gap-7 px-(--look-pad) py-8 lg:flex-row lg:gap-10 xl:gap-14"
          >
            <div className="flex flex-col gap-1 lg:w-56 lg:shrink-0 xl:w-64">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="look-name text-[0.9375rem] leading-6">{name}</h3>
                <span className="look-small">{phases.length} phases</span>
                {isComing && <ComingSoon />}
              </div>
              <p className="look-small">{isFor}.</p>
              <p className="look-small">{leavesOut}</p>
            </div>
            <Lane name={name} phases={routes[track].phases} />
          </LookCell>
        )
      )}
      {comingSoon.everyPhase && (
        <LookCell className="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-(--look-pad) py-5">
          <p className="look-name look-body">Every phase</p>
          <ComingSoon />
          <p className="look-body">No team can finish a whole route yet.</p>
        </LookCell>
      )}
    </LookFrame>
  )
}
