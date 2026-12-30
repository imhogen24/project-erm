import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { LookRead } from "@/components/look/read"
import { LookRowsWaiting } from "@/components/look/waiting"
import { MeetingsBox } from "@/components/meetings/meetings-box"
import { PlanMeeting } from "@/components/meetings/meeting-dialog"
import type { ShownMeetings } from "@/lib/meetings/shown"
import { meetingsPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { openMeetings } from "@/server/meetings/access"
import { readMeetings } from "@/server/meetings/read-meetings"

type Read = { projectId: string; reading: Promise<ShownMeetings> }

async function Plan({ projectId, reading }: Read) {
  const { plan } = await reading

  return plan && <PlanMeeting projectId={projectId} plan={plan} />
}

async function Meetings({ projectId, reading }: Read) {
  const { upcoming, past } = await reading

  return (
    <div className="look-parts">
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
    </div>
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
  // sent as one. The meetings follow on their own.
  const { mayPlan } = await orNotFound(openMeetings({ ctx, projectId }))
  const reading = readMeetings({ ctx, input: { projectId } })

  // Whoever waits for it hears of a failure. Until then it is not one nobody heard of.
  reading.catch(() => undefined)

  return (
    <AppFrame project={opened} current={meetingsPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Meetings"
        actions={
          mayPlan && (
            <LookRead waiting={<Button disabled>Plan a meeting</Button>}>
              <Plan projectId={projectId} reading={reading} />
            </LookRead>
          )
        }
      >
        <LookRead waiting={<LookRowsWaiting title="Upcoming" hasUnder />}>
          <Meetings projectId={projectId} reading={reading} />
        </LookRead>
      </PageSheet>
    </AppFrame>
  )
}
