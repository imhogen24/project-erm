import { cache } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { MeetingsBox } from "@/components/meetings/meetings-box"
import { PlanMeeting } from "@/components/meetings/meeting-dialog"
import { meetingsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { openMeetings } from "@/server/meetings/access"
import { readMeetings } from "@/server/meetings/read-meetings"

// The parts of the page and its button read the same meetings.
const readOnce = cache(async (projectId: string) =>
  readMeetings({ ctx: await myContext(), input: { projectId } })
)

async function readPlanButton(projectId: string) {
  const { plan } = await readOnce(projectId)

  return plan && <PlanMeeting projectId={projectId} plan={plan} />
}

async function readBoxes(projectId: string) {
  const { upcoming, past } = await readOnce(projectId)

  return (
    <>
      <MeetingsBox
        projectId={projectId}
        title="Upcoming"
        empty="No upcoming meetings"
        meetings={upcoming}
      />
      <MeetingsBox
        projectId={projectId}
        title="Past"
        empty="No past meetings"
        meetings={past}
        isOver
      />
    </>
  )
}

// The planned meetings of a project. The leader and the confirmed supervisor plan them,
// and everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const ctx = await myContext()

  // Whether the page is there for this person comes first, so that "Page not found" is
  // sent as one.
  const { mayPlan } = await orNotFound(openMeetings({ ctx, projectId }))

  return (
    <AppFrame project={opened} current={meetingsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Meetings"
        actions={mayPlan && <LookPart read={() => readPlanButton(projectId)} />}
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={3} hasFaces />
                <LookGhostList rows={2} hasFaces />
              </LookLoading>
            }
            read={() => readBoxes(projectId)}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
