import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { CycleBoxes } from "@/components/work/cycle-boxes"
import { WorkTable } from "@/components/work/work-table"
import { WorkToolbar } from "@/components/work/work-toolbar"
import { calendarPath, projectPath, workPath } from "@/lib/project-paths"
import { countWork } from "@/lib/project-work"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import "@/lib/tools"
import {
  chosenWork,
  firstOf,
  nothingChosen,
  readWorkChoices,
} from "@/lib/work-choices"
import { readProjectWork } from "@/server/work/read-work"

// All the work of a project in one place, for everyone on it: as a list, or by the
// two-week cycles of its agreed calendar. It only reads. Each row leads to where the
// work is done.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const query = await searchParams

  const { rows, semester, today, mayHaveWork } = await orNotFound(
    readProjectWork({ ctx: await myContext(), input: { projectId } })
  )

  const asked = readWorkChoices(query)

  // Someone who can have no work of their own has no choice of Mine.
  const choices = mayHaveWork ? asked : { ...asked, whose: "Everyone" as const }
  const shown = chosenWork(rows, choices)
  const { toDo, finished } = countWork(rows)

  return (
    <AppFrame project={opened} current={workPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Work"
        below={
          <p className="text-sm text-muted-foreground">
            {toDo} to do, {finished} finished
          </p>
        }
        toolbar={
          <WorkToolbar
            projectId={projectId}
            choices={choices}
            asksWhose={mayHaveWork}
          />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {choices.view === "List" ? (
            shown.length === 0 ? (
              <EmptyState
                title={nothingChosen(choices)}
                drawing={choices.whose === "Mine" ? "bracket" : "flange"}
              />
            ) : (
              <WorkTable title="Work" rows={shown} />
            )
          ) : semester ? (
            <CycleBoxes
              projectId={projectId}
              rows={rows}
              semester={semester}
              today={today}
              asked={firstOf(query.cycle)}
            />
          ) : (
            <EmptyState
              title="The calendar is not agreed yet"
              drawing="gear"
              action={
                <Button asChild>
                  <Link href={calendarPath(projectId)}>Open calendar</Link>
                </Button>
              }
            />
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
