import Link from "next/link"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookRead } from "@/components/look/read"
import { LookRowsWaiting } from "@/components/look/waiting"
import { LibraryTable } from "@/components/standards/library-table"
import { SEE_PLANS_ID, standardsPath } from "@/lib/own-standards"
import { planPath } from "@/lib/plan-page"
import { myContext } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace, type EnteredWorkspace } from "@/lib/workspaces"
import { listStandards } from "@/server/standards/read-standards"
import { limitProblem } from "@/server/workspaces/check-limit"

async function Library({
  workspaceId,
  entered: { role, workspace },
}: {
  workspaceId: string
  entered: EnteredWorkspace
}) {
  const entries = await listStandards({
    ctx: await myContext(),
    input: { workspaceId },
  })

  const problem = limitProblem({ workspace, limit: "ownStandardsLibrary" })
  const isOwner = role === "owner"

  return (
    <div className="look-parts">
      {problem && (
        <div className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
          <p className="font-medium">{problem}</p>
          <Link
            id={SEE_PLANS_ID}
            href={planPath(workspaceId)}
            className="look-text-link"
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
  )
}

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
        <LookRead
          waiting={<LookRowsWaiting title="Standards and methods" hasUnder />}
        >
          <Library workspaceId={workspaceId} entered={entered} />
        </LookRead>
      </PageSheet>
    </AppFrame>
  )
}
