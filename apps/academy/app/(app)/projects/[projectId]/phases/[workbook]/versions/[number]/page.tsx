import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookState } from "@/components/look/state"
import { ChecksBox, SignOffBox } from "@/components/phases/phase-boxes"
import { FailedTestsBox } from "@/components/phases/failed-test-boxes"
import { KeptScreensBox } from "@/components/phases/version-boxes"
import { statedChecks } from "@/lib/check-state"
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

  const view = await orNotFound(
    readVersion({
      ctx: await myContext(),
      input: { projectId, workbook, version },
    })
  )

  const { phase, number, approvedAt, screens, signOffs } = view

  const backTo = phasePath(projectId, phase.workbook)

  return (
    <AppFrame project={opened} current={backTo}>
      <PageSheet
        above={<BackLink href={backTo}>{phaseTitle(phase)}</BackLink>}
        title={`${phaseTitle(phase)}, version ${number}`}
        below={
          <div className="look-facts">
            <LookState kind="screen" is="locked" />
            <span>Approved {shownDay(dayOf(approvedAt))}</span>
          </div>
        }
      >
        <div className="look-page look-phase-page">
          <div className="look-columns">
            <div className="look-column">
              <KeptScreensBox
                projectId={projectId}
                version={number}
                screens={screens}
              />
              <ChecksBox
                projectId={projectId}
                checks={statedChecks(view.checks, { state: "approved" })}
                isOpened
                version={number}
              />
              {view.failedTests.length > 0 && (
                <FailedTestsBox
                  projectId={projectId}
                  workbook={phase.workbook}
                  tests={view.failedTests}
                />
              )}
            </div>
            <div className="look-column">
              <SignOffBox rows={signOffs} />
            </div>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
