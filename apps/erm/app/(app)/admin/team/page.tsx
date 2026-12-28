import {
  CheckCircleIcon,
  CircleDashedIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr"
import Link from "next/link"
import { redirect } from "next/navigation"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { AppSidebar } from "@/components/app-sidebar"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import type { Role } from "@/db/schema"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { projectsWaitingForTeam } from "@/lib/team"
import { getDatabase } from "@/server/database"
import {
  otherRunningProjects,
  type TeamProblem,
  type TeamlessProject,
} from "@/server/staff/team"

import { roleNames, trackName } from "./names"

// The roles the list reports on, in the order it shows them.
const slots: readonly Role[] = ["PM", "OM", "FO"]

const problemLabels: Record<TeamProblem, string> = {
  multiple_le: "More than one Lead Engineer",
  pm_is_le: "PM is also Lead Engineer",
}

// One chip per role: filled when someone holds it, orange when nobody does.
// Broken team rules show as orange chips alongside them so IT/Admin can spot
// live projects that need a role removed.
function TeamSlots({
  missing,
  problems,
}: {
  missing: Role[]
  problems: TeamProblem[]
}) {
  return (
    <div className="flex flex-col gap-2">
      {missing.length > 0 && (
        <span className="sr-only">
          Missing: {missing.map((role) => roleNames[role]).join(", ")}
        </span>
      )}
      <ul aria-hidden className="flex flex-wrap gap-2">
        {slots.map((role) => {
          const open = missing.includes(role)

          return (
            <li
              key={role}
              title={
                open ? `No ${roleNames[role]} yet` : `Has a ${roleNames[role]}`
              }
              data-open={open}
              className="status-chip"
            >
              {open ? (
                <CircleDashedIcon className="size-4" />
              ) : (
                <CheckCircleIcon weight="fill" className="size-4" />
              )}
              {roleNames[role]}
            </li>
          )
        })}
      </ul>
      {problems.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {problems.map((problem) => (
            <span key={problem} data-open={true} className="status-chip">
              <WarningCircleIcon
                aria-hidden
                weight="fill"
                className="size-4"
              />
              {problemLabels[problem]}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function ProjectTiles({
  projects,
  buttonLabel,
  variant,
}: {
  projects: TeamlessProject[]
  buttonLabel: string
  variant: "default" | "secondary"
}) {
  return (
    <ul className="relative grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
      {projects.map((project) => (
        <li
          key={project.id}
          className="tile link-tile relative flex flex-col justify-between gap-6"
        >
          <Link
            href={`/admin/team/${project.id}`}
            aria-hidden
            tabIndex={-1}
            className="tile-cover"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-lg leading-snug font-semibold [overflow-wrap:anywhere]">
              {project.name}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="secondary">
                {trackName(project.serviceTrack)}
              </Badge>
              <span className="tabular-nums">{project.requestId}</span>
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <TeamSlots missing={project.missing} problems={project.problems} />
            <Button
              asChild
              size="lg"
              variant={variant}
              className="above-stretch h-11 w-full px-6 text-base sm:w-fit sm:self-end"
            >
              <Link href={`/admin/team/${project.id}`}>{buttonLabel}</Link>
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default async function Page() {
  const session = await requireSession()

  if (!(await isItAdmin(session.user.id))) {
    redirect("/")
  }

  // The same read as the sidebar's count, once per request, so the list and
  // the count always agree.
  const [needing, others] = await Promise.all([
    projectsWaitingForTeam(session.user.id),
    otherRunningProjects(getDatabase(), session.user.id),
  ])

  return (
    <>
      <MobileBar className="xl:hidden" canInvite />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar name={session.user.name} current="team" canInvite />
        <main className="table-project table-home">
          <PageSheet title={"Projects that need a team"}>
            <div className="relative flex flex-col gap-10">
              <section aria-label="Projects that need a team">
                {needing.length === 0 ? (
                  <EmptyState
                    className="relative"
                    title="No project needs a team"
                    description="Every running project has a PM and an OM."
                  />
                ) : (
                  <ProjectTiles
                    projects={needing}
                    buttonLabel="Assign"
                    variant="default"
                  />
                )}
              </section>
              {others.length > 0 && (
                <section
                  aria-labelledby="other-running-projects"
                  className="flex flex-col gap-5 border-t border-foreground/20 pt-8"
                >
                  <h2
                    id="other-running-projects"
                    className="text-lg font-medium"
                  >
                    Other running projects
                  </h2>
                  <ProjectTiles
                    projects={others}
                    buttonLabel="Open team"
                    variant="secondary"
                  />
                </section>
              )}
            </div>
          </PageSheet>
        </main>
      </div>
    </>
  )
}
