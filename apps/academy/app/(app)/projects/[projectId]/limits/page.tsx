import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ApprovalBox, LimitsBox } from "@/components/limits/limits-boxes"
import { limitsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readLimits } from "@/server/limits/read-limits"

// The limits the project's checks read. Its confirmed supervisor changes them,
// and everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { limits, mayChange, approval } = await orNotFound(
    readLimits({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={limitsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Limits"
      >
        <div className="look-page">
          <LimitsBox
            projectId={projectId}
            limits={limits}
            mayChange={mayChange}
          />
          <ApprovalBox projectId={projectId} approval={approval} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
