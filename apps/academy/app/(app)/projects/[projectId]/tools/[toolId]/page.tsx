import { listComments, whyNoComment } from "@imhogen/engine/comments/comments"
import type { FormValues } from "@imhogen/engine/fields/values"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { toolAsShown } from "@imhogen/engine/records/shown-fields"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { getTool } from "@imhogen/engine/tools/registry"
import { notFound, redirect } from "next/navigation"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { RecordComments } from "@imhogen/ui/components/record-comments"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { ToolSheet } from "@imhogen/ui/components/tool-sheet"
import { controlFacts } from "@imhogen/ui/lib/control-facts"
import { shownThreads } from "@imhogen/ui/lib/shown-threads"
import { AppFrame } from "@/components/app-frame"
import { AcademyRecordApp } from "@/components/tools/record-app"
import { projectPath, toolPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { enterProject, myContext } from "@/lib/projects"
import { roleNames } from "@/lib/role-names"
import { toolTitle } from "@/lib/tool-id"
// The tools, before one is looked up.
import "@/lib/tools"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { withPickLists } from "@/server/phases/pick-lists"
import { startingValues } from "@/server/phases/starting-values"

import { saveDraftAction } from "./actions"
import { addCommentAction, resolveCommentAction } from "./comment-actions"

// One screen of a phase, whichever it is: its state and document control, its
// fields, and the comments on it. A whole phase is submitted and approved, never
// one screen, so there is no such button here.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; toolId: string }>
}) {
  const { projectId, toolId } = await params
  const opened = await enterProject(projectId)
  const { project } = opened
  const tool = getTool(toolId)
  const route = routes[project.serviceTrack]

  if (
    !tool ||
    !route.phases.some(({ workbook }) => workbook === tool.workbook)
  ) {
    notFound()
  }

  const ctx = await myContext()

  const phase = (await phaseStatesOf(ctx.database, [projectId])).find(
    ({ workbook }) => workbook === tool.workbook
  )

  if (!phase) {
    redirect(projectPath(projectId))
  }

  const { record, state, cycle, can, control } = await getRecordScreen(
    ctx.database,
    ctx.actor,
    projectId,
    toolId
  )

  const [threads, noComment, start, sentBack, shown] = await Promise.all([
    record && listComments({ ctx, input: { recordId: record.id } }),
    whyNoComment(ctx.database, ctx.actor, { projectId, toolId }),
    record || !can.write ? {} : startingValues(ctx, { projectId, toolId }),
    record &&
      state !== "notStarted" &&
      sentBackReason(ctx.database, { id: record.id, state }),
    withPickLists(
      ctx.database,
      projectId,
      toolAsShown(tool, { client: false })
    ),
  ])

  return (
    <AppFrame project={opened} current={toolPath(projectId, toolId)}>
      <ToolSheet
        topBar={{
          title: toolTitle({ toolId, name: tool.name }),
          state,
          iteration: control?.iteration,
          projectHref: projectPath(projectId),
          projectName: project.name,
          tier: route.name,
          requestId: project.requestId,
          control: controlFacts(control),
        }}
      >
        {record || can.write ? (
          <AcademyRecordApp>
            <RecordForm
              tool={shown}
              projectId={projectId}
              cycle={cycle}
              // SAFETY: a saved payload was checked against the tool's
              // definition when it was written, and a starting one is made of
              // its fields.
              values={(record?.shown ?? start) as FormValues}
              recordId={record?.id}
              updatedAt={record?.updatedAt.toISOString()}
              canWrite={can.write}
              canApprove={false}
              signable={[]}
              save={saveDraftAction}
              // The supervisor's words when they sent the whole phase back.
              sentBack={sentBack || undefined}
              openForChange={phase.changeReason}
            />
          </AcademyRecordApp>
        ) : (
          <EmptyState drawing="gear" title="Not started yet" />
        )}
        {record && threads && (
          <RecordComments
            recordId={record.id}
            threads={shownThreads(threads)}
            add={addCommentAction}
            resolve={resolveCommentAction}
            canWrite={noComment === undefined}
            roleTitles={roleNames}
          />
        )}
      </ToolSheet>
    </AppFrame>
  )
}
