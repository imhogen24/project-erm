import { PlusIcon } from "@phosphor-icons/react/ssr"

import { LookCell, LookFrame } from "@/components/look/frame"
import { Gate } from "@/components/website/gate"
import { routes } from "@/lib/project-routes"
import { routeCells } from "@/lib/website"

// The routes that are open, each with what it is for. Pressed, one shows its phases, with
// their own numbers, and closes the one before. It is the browser's own <details>, so it
// needs no script, and every phase is in the page from the start.
export function RouteList() {
  return (
    <LookFrame>
      {routeCells().map(({ track, name, isFor, leavesOut }) => {
        const { phases } = routes[track]

        return (
          <LookCell key={track}>
            <details name="routes" className="route">
              <summary className="route-row look-focus">
                <h3 className="look-caption look-name">{name}</h3>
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
    </LookFrame>
  )
}
