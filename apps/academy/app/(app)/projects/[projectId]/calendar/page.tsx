import { shownDay } from "@imhogen/engine/fields/shown-day"
import { cache } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { SentBackNotice } from "@imhogen/ui/components/send-back"
import { AppFrame } from "@/components/app-frame"
import { LookPart } from "@/components/look/part"
import { LookLoading, LookGhostList } from "@/components/look/ghost"
import {
  ChangeCalendar,
  DecideCalendar,
} from "@/components/projects/calendar-decision"
import { CalendarEditor } from "@/components/projects/calendar-editor"
import {
  CalendarFields,
  CalendarTable,
} from "@/components/projects/calendar-table"
import { dayOf } from "@/lib/project-calendar"
import { calendarPath, projectPath } from "@/lib/project-paths"
import { phaseTitle, routes } from "@/lib/project-routes"
import {
  enterProject,
  myContext,
  orNotFound,
  type EnteredProject,
} from "@/lib/projects"
import { readCalendars } from "@/server/projects/read-calendar"

const statuses = {
  draft: "Draft",
  proposed: "Waiting for the supervisor",
  sent_back: "Sent back",
  agreed: "Agreed",
  replaced: "Replaced",
} as const

const readCalendarsOnce = cache(async (projectId: string) =>
  orNotFound(readCalendars({ ctx: await myContext(), input: { projectId } }))
)

// What is shown and what this person may do: the one being worked on, with the one in force
// under it.
async function viewOf(projectId: string) {
  const { open, agreed, may } = await readCalendarsOnce(projectId)
  const shown = open ?? agreed

  return {
    shown,
    agreed: open && agreed,
    may,
    seen: shown && { calendarId: shown.id, revision: shown.revision },
    isEditing:
      may.change &&
      (shown === undefined ||
        shown.status === "draft" ||
        shown.status === "sent_back"),
  }
}

async function readState({ projectId }: { projectId: string }) {
  const { shown } = await viewOf(projectId)

  return (
    shown && (
      <span data-open={shown.status !== "agreed"} className="status-chip w-fit">
        {statuses[shown.status]}
      </span>
    )
  )
}

async function readChangeButton({ projectId }: { projectId: string }) {
  const { isEditing, may, seen } = await viewOf(projectId)

  return (
    !isEditing &&
    may.change &&
    seen && <ChangeCalendar projectId={projectId} seen={seen} />
  )
}

async function readBody({
  opened: { project, details },
}: {
  opened: EnteredProject
}) {
  const projectId = project.id
  const today = dayOf(new Date())
  const { shown, agreed, may, seen, isEditing } = await viewOf(projectId)

  const facts = {
    defence: details.defenceDate,
    weeks: details.durationWeeks,
    phases: routes[project.serviceTrack].phases.map((phase) => ({
      number: phase.number,
      title: phaseTitle(phase),
      gate: phase.gate,
    })),
  }

  return (
    <>
      {shown?.status === "sent_back" && (
        <SentBackNotice reason={shown.reason} />
      )}
      {isEditing ? (
        <CalendarEditor
          projectId={projectId}
          facts={facts}
          today={today}
          saved={
            shown
              ? { startDate: shown.startDate, dates: shown.dates }
              : { startDate: "", dates: {} }
          }
          seen={seen}
        />
      ) : shown ? (
        <>
          <CalendarFields
            facts={facts}
            calendar={shown}
            startLabel="Semester Project Start Date"
          >
            <span>{shownDay(shown.startDate || "-")}</span>
          </CalendarFields>
          <CalendarTable facts={facts} calendar={shown} today={today} />
        </>
      ) : (
        <EmptyState title="No calendar yet" />
      )}
      {agreed && (
        <CalendarTable
          title={`Agreed calendar, from ${shownDay(agreed.startDate)}`}
          facts={facts}
          calendar={agreed}
          today={today}
          isQuiet
        />
      )}
      {may.decide && seen && (
        <DecideCalendar projectId={projectId} seen={seen} />
      )}
    </>
  )
}

// The target dates of a project's phases. The leader fills them in and proposes
// them, the confirmed supervisor agrees them or sends them back, and everyone
// else on the project reads them.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  return (
    <AppFrame project={opened} current={calendarPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Calendar"
        below={
          <div className="flex min-h-6">
            <LookPart read={() => readState({ projectId })} />
          </div>
        }
        actions={<LookPart read={() => readChangeButton({ projectId })} />}
      >
        <div className="look-page">
          <LookPart
            ghost={
              <LookLoading>
                <LookGhostList rows={1} />
                <LookGhostList rows={7} />
              </LookLoading>
            }
            read={() => readBody({ opened })}
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
