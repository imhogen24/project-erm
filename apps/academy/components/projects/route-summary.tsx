import { LookPanel } from "@/components/look/panel"
import { LookRing } from "@/components/look/ring"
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
    <LookPanel className="flex flex-col gap-3 p-4 text-sm">
      <p className="font-medium text-foreground">{routeName(answers)}</p>
      <ol className="look-road">
        {phases.map((phase) => (
          <li key={phase.number}>
            <LookRing part={0} />
            {phaseTitle(phase)}
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground">{leavesOut}</p>
    </LookPanel>
  )
}
