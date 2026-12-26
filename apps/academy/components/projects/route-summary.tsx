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
    <div className="note-panel flex flex-col gap-3 text-sm">
      <p className="text-base font-semibold">{routeName(answers)}</p>
      <ol className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {phases.map((phase) => (
          <li key={phase.number}>{phaseTitle(phase)}</li>
        ))}
      </ol>
      <p className="text-muted-foreground">{leavesOut}</p>
    </div>
  )
}
