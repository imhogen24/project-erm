import { ArrowUpRightIcon, PlusIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Grain } from "@imhogen/ui/components/grain"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Card, CardHeader, CardTitle } from "@imhogen/ui/components/ui/card"
import { PhaseChip } from "@/components/phases/phase-chip"
import { StateChip } from "@/components/projects/state-chip"
import { WorkspaceForm } from "@/components/workspace-form"
import type { ShownPhaseState } from "@/lib/phase-state"
import { projectPath } from "@/lib/project-paths"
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
  // Named only on a tile of another workspace.
  workspace?: string
}

// The last tile of a workspace's page, for a student. With `refused` the
// workspace is at its plan's limit, and it says so in place of the link.
export type StartTile = {
  href: string
  refused?: string
  // Where the workspace can get a larger plan.
  plans: string
}

// Every box is a whole number of grid squares and shares its lines, as on the
// ERM's Your projects.
const square = "grid-square relative isolate min-w-0 bg-background"

function Tile({ project }: { project: ProjectTile }) {
  return (
    <li className={square}>
      <Grain />
      <Link
        href={projectPath(project.id)}
        className="group block h-full outline-none focus-visible:bg-primary/10"
      >
        <Card className="h-full justify-between gap-6 rounded-none border-0 bg-transparent py-0 shadow-none ring-0 transition-colors group-hover:bg-primary/5">
          <CardHeader className="gap-2 px-6 pt-6">
            <CardTitle className="text-lg leading-snug [overflow-wrap:anywhere]">
              {project.title}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="secondary" className="whitespace-normal">
                {project.route}
              </Badge>
              <span className="tabular-nums">{project.code}</span>
              <span>Your roles: {project.roles.map(shortRole).join(", ")}</span>
            </div>
            {project.workspace && (
              <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                {project.workspace}
              </p>
            )}
          </CardHeader>
          <div className="flex items-center justify-between px-6 pb-6 text-muted-foreground transition-colors group-hover:text-primary">
            {project.state === "ready" && project.phase ? (
              <PhaseChip
                state={project.phase.state}
                number={project.phase.number}
              />
            ) : (
              <StateChip state={project.state} />
            )}
            <ArrowUpRightIcon aria-hidden className="size-5" />
          </div>
        </Card>
      </Link>
    </li>
  )
}

function Start({ start: { href, refused, plans } }: { start: StartTile }) {
  const plus = (
    <span className="flex size-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--surface-tile)] transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
      <PlusIcon aria-hidden className="size-6" />
    </span>
  )

  return (
    <li className={square}>
      <Grain />
      {refused ? (
        <div className="flex h-full cursor-not-allowed flex-col items-center justify-center gap-3 p-6 text-center">
          <span aria-hidden className="opacity-45">
            {plus}
          </span>
          <span className="text-lg text-muted-foreground">
            Start new project
          </span>
          <span className="text-sm text-muted-foreground">{refused}</span>
          <Link
            href={plans}
            className="rounded-[var(--radius-control)] text-sm underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            See plans
          </Link>
        </div>
      ) : (
        <Link
          href={href}
          className="group flex h-full flex-col items-center justify-center gap-3 p-6 text-muted-foreground transition-colors outline-none hover:bg-primary/5 hover:text-primary focus-visible:bg-primary/10"
        >
          {plus}
          <span className="text-lg text-foreground">Start new project</span>
        </Link>
      )}
    </li>
  )
}

// The person's projects as tiles. Someone in no workspace and on no project,
// such as a contact who was removed, makes a workspace here first.
export function YourProjects({
  projects,
  start,
  needsWorkspace = false,
}: {
  projects: ProjectTile[]
  start?: StartTile
  needsWorkspace?: boolean
}) {
  const hasTiles = projects.length > 0 || start !== undefined

  const count =
    projects.length === 1 ? "1 project" : `${projects.length} projects`

  return (
    <PageSheet
      title="Your projects"
      below={<p className="text-sm text-muted-foreground">{count}</p>}
      flush={hasTiles}
    >
      {hasTiles ? (
        <ul className="grid flex-1 auto-rows-[minmax(calc(var(--cell)*2),1fr)] grid-cols-[repeat(auto-fill,minmax(min(100%,calc(var(--cell)*4)),1fr))]">
          {projects.map((project) => (
            <Tile key={project.id} project={project} />
          ))}
          {start && <Start start={start} />}
        </ul>
      ) : needsWorkspace ? (
        <WorkspaceForm />
      ) : (
        <EmptyState title="No projects yet" />
      )}
    </PageSheet>
  )
}
