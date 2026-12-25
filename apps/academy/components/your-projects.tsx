import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"

// Nobody can make a project yet, so there is none to list.
export function YourProjects() {
  return (
    <PageSheet
      title="Your projects"
      below={<p className="text-sm text-muted-foreground">0 projects</p>}
    >
      <EmptyState title="No projects yet" />
    </PageSheet>
  )
}
