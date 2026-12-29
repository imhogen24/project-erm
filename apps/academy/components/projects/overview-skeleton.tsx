import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  LookBar,
  LookSkeleton,
  LookSkeletonRows,
} from "@/components/look/skeleton"

// Overview while it is read. Its name is known from the check of access.
export function OverviewSkeleton({ title }: { title: string }) {
  return (
    <PageSheet
      title={title}
      below={
        <div className="look-facts">
          <LookBar className="h-6 w-28 rounded-full" />
          <LookBar className="w-24" />
          <LookBar className="h-6 w-16 rounded-full" />
        </div>
      }
    >
      <LookSkeleton className="look-overview">
        <div className="look-panel look-next h-44" data-step="3" />
        <div className="look-columns">
          <LookSkeletonRows count={7} />
          <LookSkeletonRows count={4} />
        </div>
      </LookSkeleton>
    </PageSheet>
  )
}
