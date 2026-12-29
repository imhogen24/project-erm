import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { KeptScreensBox } from "@/components/phases/version-boxes"
import { clientPhaseSubtitle } from "@/lib/client-portal"
import {
  SHARED_PATH,
  sharedProjectPath,
  sharedToolPath,
} from "@/lib/project-paths"
import { myContext, orNotFound } from "@/lib/projects"
// The tools, before the screens of a phase are listed.
import "@/lib/tools"
import { readClientPhase } from "@/server/clients/read-client-work"

// One approved phase of a project, as an outside client reads it: only its
// approval summary and the screens that were approved.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; workbook: string }>
}) {
  const { projectId, workbook } = await params

  const { project, phase, screens } = await orNotFound(
    readClientPhase({
      ctx: await myContext(),
      input: { projectId, workbook },
    })
  )

  return (
    <AppFrame current={SHARED_PATH}>
      <PageSheet
        above={
          <BackLink href={sharedProjectPath(project.id)}>
            {project.title}
          </BackLink>
        }
        title={phase.name}
        below={
          <p className="text-sm text-muted-foreground">
            {clientPhaseSubtitle(phase)}
          </p>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <KeptScreensBox
            screens={screens}
            hrefOf={(toolId) => sharedToolPath(project.id, toolId)}
            numbered
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
