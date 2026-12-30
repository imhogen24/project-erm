import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { DemoFrame } from "@/components/demo/demo-frame"
import {
  ChecksBox,
  ReleaseBox,
  ScreensBox,
  SignOffBox,
} from "@/components/phases/phase-boxes"
import { PhaseGate } from "@/components/phases/phase-gate"
import { PhaseStateLine } from "@/components/phases/phase-state-line"
import { statedChecks } from "@/lib/check-state"
import { demoPhaseView, isDemoWorkbook } from "@/lib/demo-project"
import { waitOfPhase } from "@/lib/next-step"
import { isApproved } from "@/lib/phase-state"
import { DEMO_PATH, DEMO_PROJECT_ID, phasePath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { wordOf } from "@/lib/states"

// One open phase of the public demo (02A or 02B). Any other phase is not found.
export default async function DemoPhasePage({
  params,
}: {
  params: Promise<{ workbook: string }>
}) {
  const { workbook } = await params

  if (!isDemoWorkbook(workbook)) {
    notFound()
  }

  const view = demoPhaseView(workbook)
  const { phase, state, targetDate, screens, releases, signOffs } = view
  const checks = statedChecks(view.checks, view)

  return (
    <DemoFrame current={phasePath(DEMO_PROJECT_ID, workbook)}>
      <PageSheet
        above={
          <BackLink href={DEMO_PATH} className="xl:hidden">
            Overview
          </BackLink>
        }
        title={phaseTitle(phase)}
        below={
          <div className="look-facts">
            <PhaseStateLine state={state} version={1} />
            <span>{phase.gate}</span>
            <span>Target date {shownDay(targetDate)}</span>
          </div>
        }
      >
        <div className="look-page look-phase-page">
          <PhaseGate
            headline={wordOf("phase", state)}
            says={waitOfPhase(state, "the supervisor")?.says}
            checks={checks}
          />
          <div className="look-columns">
            <div className="look-column">
              <ScreensBox
                projectId={DEMO_PROJECT_ID}
                screens={screens}
                isOpened
              />
              <ChecksBox projectId={DEMO_PROJECT_ID} checks={checks} isOpened />
            </div>
            <div className="look-column">
              <SignOffBox rows={signOffs} />
              <ReleaseBox
                projectId={DEMO_PROJECT_ID}
                workbook={workbook}
                releases={releases}
                mayTick={false}
                isIssued={isApproved(state)}
              />
            </div>
          </div>
        </div>
      </PageSheet>
    </DemoFrame>
  )
}
