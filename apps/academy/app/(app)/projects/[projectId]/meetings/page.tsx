import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { PlanMeeting } from "@/components/meetings/meeting-dialog"
import { MeetingsBox } from "@/components/meetings/meetings-box"
import { meetingsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readMeetings } from "@/server/meetings/read-meetings"

// The planned meetings of a project. The leader and the confirmed supervisor plan them,
// and everyone else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { upcoming, past, plan } = await orNotFound(
    readMeetings({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={meetingsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Meetings"
        actions={plan && <PlanMeeting projectId={projectId} plan={plan} />}
      >
        <div className="@container relative flex flex-col gap-6">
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
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
