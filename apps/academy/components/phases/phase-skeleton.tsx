import { LookGhost, LookGhostList, LookLoading } from "@/components/look/ghost"

// A phase while it is read: the panel with what it needs, then its lists.
export function PhaseSkeleton() {
  return (
    <LookLoading>
      <div
        aria-hidden
        className="look-panel look-next look-gate-panel look-gate-ghost"
        data-step="3"
      />
      <div className="look-columns">
        <LookGhostList rows={7} />
        <LookGhostList rows={4} />
      </div>
    </LookLoading>
  )
}

// A page that is one list, such as Work and Thesis.
export function ListSkeleton() {
  return (
    <LookLoading>
      <LookGhostList rows={10} />
    </LookLoading>
  )
}

// A screen of a phase: its name, then the first fields of its record.
export function ScreenSkeleton() {
  return (
    <LookLoading>
      <LookGhost className="w-48" />
      {[0, 1, 2, 3].map((index) => (
        <div key={index} aria-hidden className="flex flex-col gap-2">
          <LookGhost className="w-32" />
          <LookGhost className="look-ghost-button w-full" />
        </div>
      ))}
    </LookLoading>
  )
}
