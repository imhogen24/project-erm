import Link from "next/link"

import { AppSidebar } from "@/components/app-sidebar"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import type { ProjectNav } from "@imhogen/ui/lib/project-nav"

// What a person on the project sees at the address of a tool their roles
// may not open: the project's side tree, the tool's name, and the way back.
// Someone not on the project gets the 404 instead, so nobody learns a
// project exists (app/(app)/projects/[projectId]/tools/[toolId]/page.tsx).
export function ToolNoAccess({
  name,
  canInvite,
  project,
  toolId,
  toolName,
}: {
  name: string
  canInvite: boolean
  project: ProjectNav
  toolId: string
  toolName: string
}) {
  return (
    <>
      <MobileBar className="xl:hidden" canInvite={canInvite} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar name={name} canInvite={canInvite} project={project} />
        <main className="table-wide table-home">
          <PageSheet title={`${toolId} ${toolName}`}>
            <EmptyState
              drawing="bracket"
              title="You don't have access to this tool"
              action={
                <Button asChild size="lg">
                  <Link href={`/projects/${project.id}`}>
                    Back to the project
                  </Link>
                </Button>
              }
            />
          </PageSheet>
        </main>
      </div>
    </>
  )
}
