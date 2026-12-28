import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import {
  MissingAnswersBox,
  WorthALookBox,
} from "@/components/phases/completeness-boxes"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before a screen is listed.
import "@/lib/tools"
import { readCompleteness } from "@/server/phases/read-completeness"

// One list of everything that is missing or looks unfinished in an open phase, for a
// student whose workspace's plan includes it. It is worked out again each time.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; workbook: string }>
}) {
  const { projectId, workbook } = await params
  const opened = await enterProject(projectId)

  const { phase, missing, worthALook } = await orNotFound(
    readCompleteness({
      ctx: await myContext(),
      input: { projectId, workbook },
    })
  )

  const backTo = phasePath(projectId, phase.workbook)

  return (
    <AppFrame project={opened} current={backTo}>
      <PageSheet
        above={<BackLink href={backTo}>{phaseTitle(phase)}</BackLink>}
        title="Completeness check"
      >
        <div className="@container relative flex flex-col gap-6">
          <MissingAnswersBox missing={missing} />
          <WorthALookBox rows={worthALook} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
