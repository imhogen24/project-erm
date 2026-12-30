import Link from "next/link"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { LookMessage } from "@/components/look/message"
import { AppFrame } from "@/components/app-frame"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { LibraryTable } from "@/components/standards/library-table"
import { SEE_PLANS_ID, standardsPath } from "@/lib/own-standards"
import { planPath } from "@/lib/plan-page"
import { myContext } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace, type EnteredWorkspace } from "@/lib/workspaces"
import { listStandards } from "@/server/standards/read-standards"
import { limitProblem } from "@/server/workspaces/check-limit"

async function readLibrary({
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
    <>
      {problem && (
        <LookMessage
          role="note"
          action={
            <Link
              id={SEE_PLANS_ID}
              href={planPath(workspaceId)}
              className="look-text-link"
            >
              See plans
            </Link>
          }
        >
          <p className="font-medium">{problem}</p>
        </LookMessage>
      )}
      {(entries.length > 0 || !problem) && (
        <LibraryTable
          workspaceId={workspaceId}
          entries={entries}
          mayWrite={isOwner && !problem}
          mayRemove={isOwner}
        />
      )}
    </>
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
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={4} />
              </LookLoading>
            }
            read={() => readLibrary({ workspaceId, entered })}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
