import { ArrowUpRightIcon, PlusIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { AppSidebar } from "@/components/app-sidebar"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Grain } from "@imhogen/ui/components/grain"
import { MobileBar } from "@/components/mobile-bar"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { ProjectFilters } from "@/components/project-filters"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import { Card, CardHeader, CardTitle } from "@imhogen/ui/components/ui/card"
import {
  filterProjects,
  filtersQuery,
  readFilters,
} from "@/lib/project-filters"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import { getDatabase } from "@/server/database"
import { isClientAccount } from "@/server/intake/client-requests"
import { listProjectsFor } from "@imhogen/engine/projects/projects"
import { projectsWaitingFor } from "@imhogen/engine/projects/waiting-for-me"
import { signaturesWaitingFor } from "@imhogen/engine/records/waiting-signatures"

// Every box is a whole number of grid squares: the title is 2 squares tall and
// each project is 4 wide and 2 tall, sharing its lines with its neighbours.
const square = "grid-square relative isolate bg-background"

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await requireSession()
  const filters = readFilters(await searchParams)

  const [all, canInvite, client, waiting] = await Promise.all([
    listProjectsFor(getDatabase(), session.user.id),
    isItAdmin(session.user.id),
    isClientAccount(getDatabase(), session.user.id),
    signaturesWaitingFor(getDatabase(), session.user.id),
  ])

  const waitingForMe = await projectsWaitingFor(
    getDatabase(),
    session.user.id,
    waiting
  )

  const projects = filterProjects(all, filters, waitingForMe)

  // The projects waiting for this person among those the other filters leave,
  // for the count on the "Needs me" switch.
  const waitingCount = filterProjects(
    all,
    { ...filters, mine: false },
    waitingForMe
  ).filter((project) => waitingForMe.has(project.id)).length

  // A client starts their own projects from the last square of the grid.
  const start = client ? (
    <li className={`${square} min-w-0`}>
      <Grain />
      <Link
        href="/projects/new"
        className="group flex h-full flex-col items-center justify-center gap-3 p-6 text-muted-foreground transition-colors outline-none hover:bg-primary/5 hover:text-primary focus-visible:bg-primary/10"
      >
        <span className="flex size-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--surface-tile)] transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
          <PlusIcon aria-hidden className="size-6" />
        </span>
        <span className="text-lg text-foreground">Start new project</span>
      </Link>
    </li>
  ) : null

  // Not on any project at all, as opposed to none passing the filters.
  const empty = all.length === 0 && !client
  const noMatch = !empty && projects.length === 0 && !client

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={canInvite} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar name={session.user.name} canInvite={canInvite} />
        <main className="table-project table-home">
          <PageSheet
            title="Your projects"
            below={
              <p className="text-sm text-muted-foreground">
                {projects.length === 1
                  ? "1 project"
                  : `${projects.length} projects`}
              </p>
            }
            flush={!empty && !noMatch}
            namedBySidebar
            toolbar={
              empty ? undefined : (
                <ProjectFilters filters={filters} waitingCount={waitingCount} />
              )
            }
          >
            {empty ? (
              <EmptyState
                title="No projects yet"
                description="You are not on any project yet."
              />
            ) : noMatch ? (
              <EmptyState
                drawing="bracket"
                title={
                  filters.mine
                    ? "Nothing waiting for you matches these filters."
                    : "No projects match these filters."
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {filters.mine && (
                      <Button asChild variant="outline">
                        <Link
                          href={`/?${filtersQuery({ ...filters, mine: false })}`}
                        >
                          Show all projects
                        </Link>
                      </Button>
                    )}
                    <Button asChild variant="outline">
                      <Link href="/">Clear filters</Link>
                    </Button>
                  </div>
                }
              />
            ) : (
              <ul className="grid flex-1 auto-rows-[minmax(calc(var(--cell)*2),1fr)] grid-cols-[repeat(auto-fill,minmax(calc(var(--cell)*4),1fr))]">
                {projects.map((project) => (
                  <li key={project.id} className={`${square} min-w-0`}>
                    <Grain />
                    <Link
                      href={`/projects/${project.id}`}
                      className="group block h-full outline-none focus-visible:bg-primary/10"
                    >
                      <Card className="h-full justify-between rounded-none border-0 bg-transparent py-0 shadow-none ring-0 transition-colors group-hover:bg-primary/5">
                        <CardHeader className="gap-2 px-6 pt-6">
                          <CardTitle className="text-lg leading-snug break-words">
                            {project.name}
                          </CardTitle>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="secondary">
                              {project.serviceTrack.replace("_", " ")}
                            </Badge>
                            <p className="text-sm text-muted-foreground">
                              Your roles: {project.roles.join(", ")}
                            </p>
                          </div>
                          {/* A tool waiting for this person to sign it, such
                              as the client's signature on T3.D2.2a. */}
                          {waiting.get(project.id)?.map((toolId) => (
                            <Badge key={toolId} className="whitespace-normal">
                              {toolId} is waiting for your signature
                            </Badge>
                          ))}
                        </CardHeader>
                        <div className="flex justify-end px-6 pb-6 text-muted-foreground transition-colors group-hover:text-primary">
                          <ArrowUpRightIcon className="size-5" />
                        </div>
                      </Card>
                    </Link>
                  </li>
                ))}
                {start}
              </ul>
            )}
          </PageSheet>
        </main>
      </div>
    </>
  )
}
