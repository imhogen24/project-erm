import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ChecksBox, SignOffBox } from "@/components/phases/phase-boxes"
import { KeptScreensBox } from "@/components/phases/version-boxes"
import { dayOf } from "@/lib/project-calendar"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before a screen is listed.
import "@/lib/tools"
import { readVersion } from "@/server/phases/read-version"

// An earlier version of a phase as it was approved, to read. Only the versions the
// phase's page lists are here.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; workbook: string; number: string }>
}) {
  const { projectId, workbook, number: version } = await params
  const opened = await enterProject(projectId)

  const { phase, number, approvedAt, screens, checks, signOffs } =
    await orNotFound(
      readVersion({
        ctx: await myContext(),
        input: { projectId, workbook, version },
      })
    )

  const backTo = phasePath(projectId, phase.workbook)

  return (
    <AppFrame project={opened} current={backTo}>
      <PageSheet
        above={<BackLink href={backTo}>{phaseTitle(phase)}</BackLink>}
        title={`${phaseTitle(phase)}, version ${number}`}
        below={
          <p className="text-sm text-muted-foreground">
            Approved {shownDay(dayOf(approvedAt))}
          </p>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <KeptScreensBox
            projectId={projectId}
            version={number}
            screens={screens}
          />
          <ChecksBox
            projectId={projectId}
            checks={checks}
            isOpened
            version={number}
          />
          <SignOffBox rows={signOffs} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
