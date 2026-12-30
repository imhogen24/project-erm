import { StateRing } from "@/components/look/state"
import { LookPanel } from "@/components/look/panel"
import {
  phaseTitle,
  routeName,
  routes,
  trackOf,
  type RouteAnswers,
} from "@/lib/project-routes"

// The route the answers pick: its name, its phases in order, and what it leaves
// out.
export function RouteSummary({ answers }: { answers: RouteAnswers }) {
  const { phases, leavesOut } = routes[trackOf(answers)]

  return (
    <LookPanel className="look-text-small flex flex-col gap-3 p-4">
      <p className="look-ink-full font-medium">{routeName(answers)}</p>
      <ol className="look-road">
        {phases.map((phase) => (
          <li key={phase.number}>
            <StateRing kind="phase" is="not_open" />
            {phaseTitle(phase)}
          </li>
        ))}
      </ol>
      <p className="look-ink-quiet">{leavesOut}</p>
    </LookPanel>
  )
}
