import { PlusIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookNextRow } from "@/components/look/next-row"
import { wordOf } from "@/lib/states"
import { LookState } from "@/components/look/state"
import { LookDial, type DialPart } from "@/components/look/dial"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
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
    <LookListRow
      opens
      name={
        <LookListName
          label="Project"
          lead={<LookDial parts={project.progress.parts} />}
        >
          <Link
            href={projectPath(project.id)}
            className="look-list-title stretched-link"
          >
            {title}
          </Link>
          <span>
            {route},{" "}
            <span className="whitespace-nowrap tabular-nums">{code}</span>
          </span>
          {workspace && (
            <span className="[overflow-wrap:anywhere]">{workspace}</span>
          )}
        </LookListName>
      }
      state={
        <LookListState label="State">
          {state === "ready" && phase ? (
            <LookState kind="phase" is={phase.state}>
              P{phase.number} {wordOf("phase", phase.state)}
            </LookState>
          ) : (
            <LookState kind="project" is={state} />
          )}
        </LookListState>
      }
      facts={
        <>
          <LookListFact label="Your roles" says>
            <span>{roles.map(shortRole).join(", ")}</span>
          </LookListFact>
          <LookListFact label="Inbox">
            {waiting > 0 && (
              <span className="look-waits">{waiting} waiting for you</span>
            )}
          </LookListFact>
        </>
      }
    />
  )
}

function Start({ start: { href, refused, plans } }: { start: StartProject }) {
  return refused ? (
    <div className="look-beside flex flex-col gap-1.5 @2xl:items-end">
      <span aria-disabled="true" className="look-off">
        <PlusIcon aria-hidden className="look-icon" />
        Start new project
      </span>
      <span className="flex flex-wrap gap-x-2">
        {refused}
        <Link href={plans} className="look-text-link">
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
      <ul className="px-4 py-1 sm:px-5">
        <LookNextRow
          href={REVIEWS_PATH}
          title={`${count} waiting for your review`}
          opens="Phases to review"
          isMain
        >
          <span>The longest waiting first</span>
        </LookNextRow>
      </ul>
    </LookPanel>
  )
}

// The person's projects with what waits for a supervisor above them and, with no project,
// what to do first. Someone in no workspace and on no project, such as a contact who was
// removed, makes a workspace here first.
export function YourProjects({
  projects,
  start,
  toReview = 0,
  needsWorkspace = false,
}: {
  projects: readonly ProjectTile[]
  start?: StartProject
  // How many phases, changes and answers wait for this supervisor.
  toReview?: number
  needsWorkspace?: boolean
}) {
  const count = projects.length
  const isEmpty = count === 0

  return (
    <PageSheet
      title="Your projects"
      below={
        <p className="look-beside">
          {count === 1 ? "1 project" : `${count} projects`}
        </p>
      }
      actions={start && !isEmpty && <Start start={start} />}
    >
      <div className="flex flex-1 flex-col gap-6">
        {toReview > 0 && <ToReview count={toReview} />}
        {!isEmpty ? (
          <LookList
            label="Your projects"
            columns={{
              name: "Project",
              state: "State",
              facts: ["Your roles", "Inbox"],
            }}
            template="minmax(0, 1fr) minmax(0, 11rem) 9rem 8rem"
            isBare
          >
            {projects.map((project) => (
              <Row key={project.id} project={project} />
            ))}
          </LookList>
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
