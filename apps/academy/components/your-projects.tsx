import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { WorkspaceForm } from "@/components/workspace-form"

// Nobody can make a project yet, so there is none to list. Someone in no
// workspace makes theirs first.
export function YourProjects({
  hasWorkspace = true,
}: {
  hasWorkspace?: boolean
}) {
  return (
    <PageSheet
      title="Your projects"
      below={<p className="text-sm text-muted-foreground">0 projects</p>}
    >
      {hasWorkspace ? (
        <EmptyState title="No projects yet" />
      ) : (
        <WorkspaceForm />
      )}
    </PageSheet>
  )
}
