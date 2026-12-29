import { CaretRightIcon, PlusIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"
import type { ReactNode } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookDial, type DialPart } from "@/components/look/dial"
import { LookPanel } from "@/components/look/panel"
import { LookBar, LookSkeleton } from "@/components/look/skeleton"
import { PhaseChip } from "@/components/phases/phase-chip"
import { StateChip } from "@/components/projects/state-chip"
import { WorkspaceForm } from "@/components/workspace-form"
import type { ShownPhaseState } from "@/lib/phase-state"
import { projectPath, REVIEWS_PATH } from "@/lib/project-paths"
import type { ProjectState } from "@/lib/project-state"
import { shortRole, type Role } from "@/lib/role-names"

export type ProjectTile = {
  id: string
  title: string
  code: string
  route: string
  roles: Role[]
  state: ProjectState
  // The phase that opened last, once the project is ready.
  phase?: { number: number; state: ShownPhaseState }
  // The phases of its road, for its dial.
  progress: { parts: readonly DialPart[] }
  // Named only on a project of another workspace.
  workspace?: string
  // How many rows of the person's Inbox are of this project.
  waiting: number
}

// How a student starts a project in a workspace. With `refused` the workspace is at its
// plan's limit, and it says so in place of the link.
export type StartProject = {
  href: string
  refused?: string
  // Where the workspace can get a larger plan.
  plans: string
}

function Row({ project }: { project: ProjectTile }) {
  const { title, route, code, roles, state, phase, workspace, waiting } =
    project

  return (
    <li>
      <Link href={projectPath(project.id)} className="look-item look-project">
        <LookDial
          parts={project.progress.parts}
          className="look-project-dial"
        />
        <span className="look-project-name">{title}</span>
        <span className="look-project-facts">
          <span>
            {route}, <span className="tabular-nums">{code}</span>
          </span>
          <span>Your roles: {roles.map(shortRole).join(", ")}</span>
          {workspace && (
            <span className="[overflow-wrap:anywhere]">{workspace}</span>
          )}
        </span>
        <span className="look-project-state">
          {waiting > 0 && (
            <span className="look-waits">{waiting} waiting for you</span>
          )}
          {state === "ready" && phase ? (
            <PhaseChip state={phase.state} number={phase.number} />
          ) : (
            <StateChip state={state} />
          )}
          <CaretRightIcon
            aria-hidden
            className="look-project-caret size-3.5 shrink-0"
          />
        </span>
      </Link>
    </li>
  )
}

function Start({ start: { href, refused, plans } }: { start: StartProject }) {
  return refused ? (
    <div className="flex flex-col gap-1.5 text-sm text-muted-foreground @2xl:items-end">
      <span aria-disabled="true" className="look-off">
        <PlusIcon aria-hidden className="size-4" />
        Start new project
      </span>
      <span className="flex flex-wrap gap-x-2">
        {refused}
        <Link
          href={plans}
          className="rounded-sm text-foreground underline underline-offset-4"
        >
          See plans
        </Link>
      </span>
    </div>
  ) : (
    <Button asChild>
      <Link href={href}>
        <PlusIcon aria-hidden />
        Start new project
      </Link>
    </Button>
  )
}

// What waits for a supervisor, over their projects, with the way to the list that has the
// longest waiting first.
function ToReview({ count }: { count: number }) {
  return (
    <LookPanel
      step={3}
      role="region"
      aria-label="Phases to review"
      className="look-next"
    >
      <Link href={REVIEWS_PATH} className="look-next-link px-4 py-3.5 sm:px-5">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[1.0625rem] leading-6 font-medium tracking-[-0.01em] text-foreground">
            {count} waiting for your review
          </span>
          <span>The longest waiting first</span>
        </span>
        <span aria-hidden data-main className="look-pill">
          Phases to review
        </span>
      </Link>
    </LookPanel>
  )
}

// The page around the person's projects: its head, what waits for a supervisor and, with no
// project, what to do first. All of it is known before the list is read, so nothing moves
// when the rows come. Someone in no workspace and on no project, such as a contact who was
// removed, makes a workspace here first.
export function YourProjects({
  count,
  start,
  toReview = 0,
  needsWorkspace = false,
  children,
}: {
  // How many projects the person is on.
  count: number
  start?: StartProject
  // How many phases, changes and answers wait for this supervisor.
  toReview?: number
  needsWorkspace?: boolean
  // The rows, in a `Suspense` with their shape.
  children: ReactNode
}) {
  const isEmpty = count === 0

  return (
    <PageSheet
      title="Your projects"
      below={
        <p className="text-sm text-muted-foreground">
          {count === 1 ? "1 project" : `${count} projects`}
        </p>
      }
      actions={start && !isEmpty && <Start start={start} />}
    >
      <div className="flex flex-1 flex-col gap-6">
        {toReview > 0 && <ToReview count={toReview} />}
        {!isEmpty ? (
          children
        ) : needsWorkspace ? (
          <WorkspaceForm />
        ) : (
          <EmptyState
            title="No projects yet"
            action={start && <Start start={start} />}
          />
        )}
      </div>
    </PageSheet>
  )
}

export function ProjectRows({
  projects,
}: {
  projects: readonly ProjectTile[]
}) {
  return (
    <ul aria-label="Your projects" className="look-projects">
      {projects.map((project) => (
        <Row key={project.id} project={project} />
      ))}
    </ul>
  )
}

// As many rows as will come, while they are read.
export function ProjectRowsSkeleton({ count }: { count: number }) {
  return (
    <LookSkeleton className="look-projects">
      {Array.from({ length: count }, (_, row) => (
        <div key={row} className="look-item look-project">
          <LookBar className="look-project-dial size-8 rounded-full" />
          <LookBar className="look-project-name my-[0.3125rem] w-56 max-w-full" />
          <LookBar className="look-project-facts my-1 w-40" />
          <LookBar className="look-project-state h-6 w-24 rounded-full" />
        </div>
      ))}
    </LookSkeleton>
  )
}
