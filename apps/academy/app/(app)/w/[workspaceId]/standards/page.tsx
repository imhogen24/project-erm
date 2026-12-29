import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LibraryTable } from "@/components/standards/library-table"
import { SEE_PLANS_ID, standardsPath } from "@/lib/own-standards"
import { planPath } from "@/lib/plan-page"
import { myContext, orNotFound } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace } from "@/lib/workspaces"
import { listStandards } from "@/server/standards/read-standards"
import { limitProblem } from "@/server/workspaces/check-limit"

// The standards and methods a workspace's owner writes for its teams, who find them in
// the panel Standards and methods. Once the plan no longer includes them, they can still
// be read, and the owner can only remove one.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)

  const entries = await orNotFound(
    listStandards({ ctx: await myContext(), input: { workspaceId } })
  )

  const problem = limitProblem({
    workspace: entered.workspace,
    limit: "ownStandardsLibrary",
  })

  const isOwner = entered.role === "owner"

  return (
    <AppFrame entered={entered} current={standardsPath(workspaceId)}>
      <PageSheet
        above={
          <BackLink href={workspacePath(workspaceId)} className="xl:hidden">
            Your projects
          </BackLink>
        }
        title="Standards library"
      >
        <div className="@container relative flex flex-col gap-6">
          {problem && (
            <div className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
              <p className="font-medium">{problem}</p>
              <Link
                id={SEE_PLANS_ID}
                href={planPath(workspaceId)}
                className="rounded-[var(--radius-control)] underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                See plans
              </Link>
            </div>
          )}
          {(entries.length > 0 || !problem) && (
            <LibraryTable
              workspaceId={workspaceId}
              entries={entries}
              mayWrite={isOwner && !problem}
              mayRemove={isOwner}
            />
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
