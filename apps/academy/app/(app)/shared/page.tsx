import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import { AppFrame } from "@/components/app-frame"
import { WELCOME_PATH } from "@/lib/auth-page"
import { SHARED_PATH, sharedProjectPath } from "@/lib/project-paths"
import { isAccountSetUp, myContext } from "@/lib/projects"
import {
  listSharedProjects,
  type SharedProjectTile,
} from "@/server/clients/read-shared"

function Row({ project }: { project: SharedProjectTile }) {
  return (
    <LookListRow
      opens
      name={
        <LookListName label="Project">
          <Link
            href={sharedProjectPath(project.id)}
            className="look-list-title stretched-link"
          >
            {project.title}
          </Link>
          <span>
            {project.route},{" "}
            <span className="whitespace-nowrap tabular-nums">
              {project.code}
            </span>
          </span>
        </LookListName>
      }
      state={
        <LookListState label="State">
          {project.status && <LookState kind="project" is={project.status} />}
        </LookListState>
      }
      facts={
        <LookListFact label="Progress">
          <span>{project.progress}</span>
        </LookListFact>
      }
    />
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
    <Link href={WELCOME_PATH} className="look-press-link">
      Set up a student or lecturer account
    </Link>
  )

  return (
    <AppFrame current={SHARED_PATH}>
      <PageSheet
        title="Shared with me"
        below={<p className="look-beside">{count}</p>}
      >
        {hasProjects ? (
          <div className="flex flex-col gap-6">
            <LookList
              label="Shared with me"
              columns={{ name: "Project", state: "State", facts: ["Progress"] }}
              template="minmax(0, 1fr) max-content 8rem"
              isBare
            >
              {projects.map((project) => (
                <Row key={project.id} project={project} />
              ))}
            </LookList>
            {setupLink && <div className="look-block-foot">{setupLink}</div>}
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
