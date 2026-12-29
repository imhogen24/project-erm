import { ArrowUpRightIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Grain } from "@imhogen/ui/components/grain"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Card, CardHeader, CardTitle } from "@imhogen/ui/components/ui/card"
import { AppFrame } from "@/components/app-frame"
import { StateChip } from "@/components/projects/state-chip"
import { WELCOME_PATH } from "@/lib/auth-page"
import { SHARED_PATH, sharedProjectPath } from "@/lib/project-paths"
import { isAccountSetUp, myContext } from "@/lib/projects"
import {
  listSharedProjects,
  type SharedProjectTile,
} from "@/server/clients/read-shared"

const square = "grid-square relative isolate min-w-0 bg-background"

function Tile({ project }: { project: SharedProjectTile }) {
  return (
    <li className={square}>
      <Grain />
      <Link
        href={sharedProjectPath(project.id)}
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
            </div>
          </CardHeader>
          <div className="flex items-center justify-between gap-2 px-6 pb-6 text-muted-foreground transition-colors group-hover:text-primary">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-[var(--text-body)]">
                {project.progress}
              </span>
              {project.status && <StateChip state={project.status} />}
            </div>
            <ArrowUpRightIcon aria-hidden className="size-5 shrink-0" />
          </div>
        </Card>
      </Link>
    </li>
  )
}

// Projects shared with the signed-in person as a client, newest first.
export default async function Page() {
  const ctx = await myContext()

  const [projects, setUp] = await Promise.all([
    listSharedProjects({ ctx }),
    isAccountSetUp(),
  ])

  const hasTiles = projects.length > 0

  const count =
    projects.length === 1 ? "1 project" : `${projects.length} projects`

  const setupLink = !setUp && (
    <div
      className={
        hasTiles
          ? "border-t border-foreground/20 px-6 py-4"
          : "mt-6 border-t border-foreground/20 pt-4"
      }
    >
      <Link
        href={WELCOME_PATH}
        className="inline-block rounded-[var(--radius-control)] text-sm font-medium text-foreground underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Set up a student or lecturer account
      </Link>
    </div>
  )

  return (
    <AppFrame current={SHARED_PATH}>
      <PageSheet
        title="Shared with me"
        below={<p className="text-sm text-muted-foreground">{count}</p>}
        flush={hasTiles}
      >
        {hasTiles ? (
          <>
            <ul className="grid flex-1 auto-rows-[minmax(calc(var(--cell)*2),1fr)] grid-cols-[repeat(auto-fill,minmax(min(100%,calc(var(--cell)*4)),1fr))]">
              {projects.map((project) => (
                <Tile key={project.id} project={project} />
              ))}
            </ul>
            {setupLink}
          </>
        ) : (
          <div className="flex h-full flex-col justify-between">
            <EmptyState title="Nothing is shared with you now" />
            {setupLink}
          </div>
        )}
      </PageSheet>
    </AppFrame>
  )
}
