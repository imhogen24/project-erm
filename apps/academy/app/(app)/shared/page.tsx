import { CaretRightIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { StateChip } from "@/components/projects/state-chip"
import { WELCOME_PATH } from "@/lib/auth-page"
import { SHARED_PATH, sharedProjectPath } from "@/lib/project-paths"
import { isAccountSetUp, myContext } from "@/lib/projects"
import {
  listSharedProjects,
  type SharedProjectTile,
} from "@/server/clients/read-shared"

function Row({ project }: { project: SharedProjectTile }) {
  return (
    <li>
      <Link
        href={sharedProjectPath(project.id)}
        className="look-item look-project"
      >
        <span className="look-project-name">{project.title}</span>
        <span className="look-project-facts">
          <span>
            {project.route},{" "}
            <span className="tabular-nums">{project.code}</span>
          </span>
        </span>
        <span className="look-project-state">
          <span>{project.progress}</span>
          {project.status && <StateChip state={project.status} />}
          <CaretRightIcon
            aria-hidden
            className="look-project-caret size-3.5 shrink-0"
          />
        </span>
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

  const hasProjects = projects.length > 0

  const count =
    projects.length === 1 ? "1 project" : `${projects.length} projects`

  const setupLink = !setUp && (
    <Link
      href={WELCOME_PATH}
      className="flex min-h-11 w-fit items-center rounded-sm text-sm underline underline-offset-4"
    >
      Set up a student or lecturer account
    </Link>
  )

  return (
    <AppFrame current={SHARED_PATH}>
      <PageSheet
        title="Shared with me"
        below={<p className="text-sm text-muted-foreground">{count}</p>}
      >
        {hasProjects ? (
          <div className="flex flex-col gap-6">
            <ul aria-label="Shared with me" className="look-projects">
              {projects.map((project) => (
                <Row key={project.id} project={project} />
              ))}
            </ul>
            {setupLink}
          </div>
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
