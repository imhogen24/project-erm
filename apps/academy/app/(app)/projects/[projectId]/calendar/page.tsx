import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { SentBackNotice } from "@imhogen/ui/components/send-back"
import { AppFrame } from "@/components/app-frame"
import {
  ChangeCalendar,
  DecideCalendar,
} from "@/components/projects/calendar-decision"
import { CalendarEditor } from "@/components/projects/calendar-editor"
import {
  CalendarFields,
  CalendarTable,
  CalendarWarnings,
} from "@/components/projects/calendar-table"
import { calendarPath, projectPath } from "@/lib/project-paths"
import { phaseTitle, routes } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readCalendars } from "@/server/projects/read-calendar"

const statuses = {
  draft: "Draft",
  proposed: "Waiting for the supervisor",
  sent_back: "Sent back",
  agreed: "Agreed",
  replaced: "Replaced",
} as const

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
  const { project, details } = opened

  const { open, agreed, may } = await orNotFound(
    readCalendars({ ctx: await myContext(), input: { projectId } })
  )

  const facts = {
    defence: details.defenceDate,
    weeks: details.durationWeeks,
    phases: routes[project.serviceTrack].phases.map((phase) => ({
      number: phase.number,
      title: phaseTitle(phase),
      gate: phase.gate,
    })),
  }

  // The one being worked on, with the one in force under it.
  const shown = open ?? agreed

  const isEditing =
    may.change &&
    (shown === undefined ||
      shown.status === "draft" ||
      shown.status === "sent_back")

  const seen = shown && { calendarId: shown.id, revision: shown.revision }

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
          shown && (
            <span
              data-open={shown.status !== "agreed"}
              className="status-chip w-fit"
            >
              {statuses[shown.status]}
            </span>
          )
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {shown?.status === "sent_back" && (
            <SentBackNotice reason={shown.reason} />
          )}
          {isEditing ? (
            <CalendarEditor
              projectId={projectId}
              facts={facts}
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
                startLabel="Semester Project Start Date"
              >
                <span>{shownDay(shown.startDate || "-")}</span>
              </CalendarFields>
              <CalendarWarnings facts={facts} calendar={shown} />
              <CalendarTable facts={facts} calendar={shown} />
            </>
          ) : (
            <EmptyState title="No calendar yet" />
          )}
          {!isEditing && may.change && seen && (
            <ChangeCalendar projectId={projectId} seen={seen} />
          )}
          {may.decide && seen && (
            <DecideCalendar projectId={projectId} seen={seen} />
          )}
          {open && agreed && (
            <CalendarTable
              title={`Agreed calendar, from ${shownDay(agreed.startDate)}`}
              facts={facts}
              calendar={agreed}
            />
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
