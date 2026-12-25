import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { SignOutButton } from "@imhogen/ui/components/sign-out-button"
import { requireSession } from "@/lib/session"

// Nobody can make a project yet, so there is none to list. Sign out sits here
// until Academy has its sidebar.
export default async function ProjectsPage() {
  await requireSession()

  return (
    <div className="drafting-grid min-h-svh py-[var(--inset)]">
      <main className="table-home">
        <PageSheet title="Your projects" actions={<SignOutButton />}>
          <EmptyState title="No projects yet" />
        </PageSheet>
      </main>
    </div>
  )
}
