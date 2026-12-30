import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { notFound } from "next/navigation"

import { AppFrame } from "@/components/app-frame"
import { OriginBoxes } from "@/components/linked/origin-boxes"
import { PaidDesignLine } from "@/components/linked/paid-design-line"
import { ResultsTable } from "@/components/linked/results-table"
import { linkedPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { hasLinkedPage } from "@/lib/results"
import { readLinked } from "@/server/linked/read-linked"
import { readOrigin } from "@/server/linked/read-origin"

// What a project was started from, and what its approved work gives that can start
// another one. Everyone on the project reads it, and its leader starts one. A project
// with neither has no such page.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)
  const read = { ctx: await myContext(), input: { projectId } }

  const [origin, linked] = await Promise.all([
    orNotFound(readOrigin(read)),
    hasLinkedPage(opened.project.serviceTrack)
      ? orNotFound(readLinked(read))
      : undefined,
  ])

  if (!origin && !linked) {
    notFound()
  }

  return (
    <AppFrame project={opened} current={linkedPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Linked projects"
        below={
          linked &&
          linked.rows.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {linked.started} of {linked.rows.length} started
            </p>
          )
        }
      >
        <div className="look-page @container">
          {origin && <OriginBoxes origin={origin} />}
          {linked?.paidDesign && <PaidDesignLine {...linked.paidDesign} />}
          {linked && (
            <ResultsTable
              projectId={projectId}
              rows={linked.rows}
              whyNone={linked.whyNone}
            />
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
