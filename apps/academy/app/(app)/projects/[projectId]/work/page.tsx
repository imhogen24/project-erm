import Link from "next/link"
import { cache } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { LookGhost } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { ListSkeleton } from "@/components/phases/phase-skeleton"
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
  type WorkChoices,
} from "@/lib/work-choices"
import { mayHaveWork } from "@/server/projects/project-people"
import { readProjectWork } from "@/server/work/read-work"

type Query = Record<string, string | string[] | undefined>

type Read = { projectId: string }

// Counts and list are two parts of the page, and read once.
const readWork = cache(async (projectId: string) =>
  orNotFound(readProjectWork({ ctx: await myContext(), input: { projectId } }))
)

async function WorkCount({ projectId }: Read) {
  const { toDo, finished } = countWork((await readWork(projectId)).rows)

  return (
    <p className="text-sm text-muted-foreground">
      {toDo} to do, {finished} finished
    </p>
  )
}

async function WorkShown({
  projectId,
  choices,
  cycle,
}: Read & { choices: WorkChoices; cycle?: string }) {
  const { rows, semester, today } = await readWork(projectId)

  if (choices.view === "List") {
    const shown = chosenWork(rows, choices)

    return shown.length === 0 ? (
      <EmptyState
        title={nothingChosen(choices)}
        drawing={choices.whose === "Mine" ? "bracket" : "flange"}
      />
    ) : (
      <WorkTable title="Work" rows={shown} />
    )
  }

  return semester ? (
    <CycleBoxes
      projectId={projectId}
      rows={rows}
      semester={semester}
      today={today}
      asked={cycle}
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
  )
}

// All the work of a project in one place, for everyone on it: as a list, or by the
// two-week cycles of its agreed calendar. It only reads. Each row leads to where the
// work is done. The choices come with the frame, not with the list: the address and the
// person's roles are enough for them, and a picked one holds until its list is there.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Query>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const query = await searchParams
  const asked = readWorkChoices(query)
  const asksWhose = mayHaveWork(opened.roles)

  // Someone who can have no work of their own has no choice of Mine.
  const choices = asksWhose ? asked : { ...asked, whose: "Everyone" as const }

  // Another choice is another list, so while it is read its shape stands there, never the
  // rows of the choice before. A cycle that is picked keeps the list, and the focus in it.
  const list = Object.values(choices).join(" ")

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
          <LookPart
            key={list}
            ghost={<LookGhost className="my-1 w-40" />}
            read={() => WorkCount({ projectId })}
          />
        }
        toolbar={
          <WorkToolbar
            projectId={projectId}
            choices={choices}
            asksWhose={asksWhose}
          />
        }
      >
        <div className="look-page look-phase-page">
          <LookPart
            key={list}
            ghost={<ListSkeleton />}
            read={() =>
              WorkShown({
                projectId,
                choices,
                cycle: firstOf(query.cycle),
              })
            }
          />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
