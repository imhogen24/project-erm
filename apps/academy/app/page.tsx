import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"

// Nobody can sign in yet, so there is no project to list.
export default function ProjectsPage() {
  return (
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home">
        <PageSheet title="Your projects">
          <EmptyState title="No projects yet" />
        </PageSheet>
      </main>
    </div>
  )
}
