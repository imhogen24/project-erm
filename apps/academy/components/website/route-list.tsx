import { PlusIcon } from "@phosphor-icons/react/ssr"

import { LookCell, LookFrame } from "@/components/look/frame"
import { ComingSoon } from "@/components/website/coming-soon"
import { Gate } from "@/components/website/gate"
import { routes, type Route, type ServiceTrack } from "@/lib/project-routes"
import { comingSoon, routeCells } from "@/lib/website"

// The four routes, each with what it is for. Pressed, one opens its phases, with their own
// numbers, and closes the one before. It is the browser's own <details>, so it needs no
// script, and every phase is in the page from the start.
export function RouteList({
  shown = routes,
  isEveryPhaseComing = comingSoon.everyPhase,
}: {
  shown?: Record<ServiceTrack, Route>
  isEveryPhaseComing?: boolean
}) {
  return (
    <LookFrame>
      {routeCells(shown).map(({ track, name, isFor, leavesOut, isComing }) => {
        const { phases } = shown[track]

        return (
          <LookCell key={track}>
            <details name="routes" className="route">
              <summary className="route-row look-focus">
                <span className="route-title">
                  <h3 className="look-caption look-name">{name}</h3>
                  {isComing && <ComingSoon />}
                </span>
                <span className="route-for look-body">{isFor}.</span>
                <span className="route-count look-small">
                  {phases.length} phases
                </span>
                <PlusIcon aria-hidden className="route-sign" />
              </summary>
              <div className="route-open">
                <ol aria-label={`Phases of ${name}`} className="route-phases">
                  {phases.map((phase, index) => (
                    <li key={phase.number}>
                      {index > 0 && <Gate className="sr-only" />}
                      <span className="look-small">P{phase.number}</span>{" "}
                      <span className="look-body text-foreground">
                        {phase.name}
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="look-small">{leavesOut}</p>
              </div>
            </details>
          </LookCell>
        )
      })}
      {isEveryPhaseComing && (
        <LookCell className="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-(--look-pad) py-5">
          <p className="look-name look-body">Every phase</p>
          <ComingSoon />
          <p className="look-body">No team can finish a whole route yet.</p>
        </LookCell>
      )}
    </LookFrame>
  )
}
