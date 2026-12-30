import {
  LookBar,
  LookSkeleton,
  LookSkeletonRows,
} from "@/components/look/skeleton"

// A phase while it is read: the panel with what it needs, then its lists.
export function PhaseSkeleton() {
  return (
    <LookSkeleton className="look-phase-page">
      <div
        className="look-panel look-next look-gate-panel h-56"
        data-step="3"
      />
      <div className="look-columns">
        <LookSkeletonRows count={7} />
        <LookSkeletonRows count={4} />
      </div>
    </LookSkeleton>
  )
}

// A page that is one list, such as Work and Thesis.
export function ListSkeleton() {
  return (
    <LookSkeleton>
      <LookSkeletonRows count={10} />
    </LookSkeleton>
  )
}

// A screen of a phase: its name, then the first fields of its record.
export function ScreenSkeleton() {
  return (
    <LookSkeleton className="flex flex-col gap-6">
      <LookBar className="w-48" />
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex flex-col gap-2">
          <LookBar className="w-32" />
          <LookBar className="h-16 w-full rounded-lg" />
        </div>
      ))}
    </LookSkeleton>
  )
}
