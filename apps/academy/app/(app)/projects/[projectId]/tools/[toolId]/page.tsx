import { commentTablesOf } from "@imhogen/engine/comments/comment-rows"
import { listComments, whyNoComment } from "@imhogen/engine/comments/comments"
import { mentionable } from "@imhogen/engine/comments/mentionable"
import type { FormValues } from "@imhogen/engine/fields/values"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { getTool } from "@imhogen/engine/tools/registry"
import { notFound, redirect } from "next/navigation"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { RecordComments } from "@imhogen/ui/components/record-comments"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { RowComments } from "@imhogen/ui/components/row-comments"
import { ToolSheet } from "@imhogen/ui/components/tool-sheet"
import { controlFacts } from "@imhogen/ui/lib/control-facts"
import { shownThreads } from "@imhogen/ui/lib/shown-threads"
import { AppFrame } from "@/components/app-frame"
import { AcademyRecordApp } from "@/components/tools/record-app"
import { ChangedDataNote } from "@/components/tools/changed-data-note"
import { VersionNote } from "@/components/tools/version-note"
import { hasLimitedRows, withLimitedRows } from "@/lib/limited-rows"
import { projectPath, toolPath, versionPath } from "@/lib/project-paths"
import { routes } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { roleNames } from "@/lib/role-names"
import { toolTitle } from "@/lib/tool-id"
// The tools, before one is looked up.
import "@/lib/tools"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { screenWithLists } from "@/server/phases/pick-lists"
import { marksOnScreen } from "@/server/phases/read-marks"
import { readKeptScreen } from "@/server/phases/read-version"
import { startingValues } from "@/server/phases/starting-values"

import { saveDraftAction } from "./actions"
import { addCommentAction, resolveCommentAction } from "./comment-actions"

// One screen of a phase, whichever it is: its state and document control, its
// fields, and the comments on it. A whole phase is submitted and approved, never
// one screen, so there is no such button here. With `?version=1` it is the screen as it
// was in that earlier version of its phase, only to read.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; toolId: string }>
  searchParams: Promise<{ version?: string | string[] }>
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
  const { version } = await searchParams

  const topBar = {
    title: toolTitle({ toolId, name: tool.name }),
    projectHref: projectPath(projectId),
    projectName: project.name,
    tier: route.name,
    requestId: project.requestId,
  }

  if (version !== undefined) {
    const kept = await orNotFound(
      readKeptScreen({
        ctx,
        // Asked for twice, it is no version.
        input: { projectId, toolId, version: [version].flat().join() },
      })
    )

    return (
      <AppFrame project={opened} current={toolPath(projectId, toolId)}>
        <ToolSheet
          topBar={{
            ...topBar,
            state: "locked",
            iteration: kept.control.iteration,
            control: controlFacts(kept.control),
          }}
        >
          <VersionNote
            number={kept.number}
            approvedAt={kept.approvedAt}
            backTo={versionPath(projectId, kept.phase.workbook, kept.number)}
          />
          <AcademyRecordApp>
            <RecordForm
              // Another version is another sheet, though on the same page.
              key={kept.number}
              tool={kept.tool}
              projectId={projectId}
              cycle={1}
              // SAFETY: a saved payload was checked against the tool's
              // definition when it was written.
              values={kept.shown as FormValues}
              recordId={kept.recordId}
              canWrite={false}
              canApprove={false}
              signable={[]}
              save={saveDraftAction}
            />
          </AcademyRecordApp>
        </ToolSheet>
      </AppFrame>
    )
  }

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

  const [threads, noComment, others, start, sentBack, listed, marks, limits] =
    await Promise.all([
      record && listComments({ ctx, input: { recordId: record.id } }),
      whyNoComment(ctx.database, ctx.actor, { projectId, toolId }),
      record ? mentionable(ctx.database, { projectId, toolId }) : [],
      record || !can.write ? {} : startingValues(ctx, { projectId, toolId }),
      record &&
        state !== "notStarted" &&
        sentBackReason(ctx.database, { id: record.id, state }),
      screenWithLists(ctx.database, projectId, tool),
      marksOnScreen(ctx.database, {
        projectId,
        track: project.serviceTrack,
        workbook: phase.workbook,
        toolId,
      }),
      hasLimitedRows(toolId) ? limitsOfPhase(ctx.database, phase) : undefined,
    ])

  const shown = limits ? withLimitedRows(listed, limits) : listed

  const comments =
    record && threads
      ? {
          recordId: record.id,
          threads: shownThreads(threads),
          add: addCommentAction,
          resolve: resolveCommentAction,
          canWrite: noComment === undefined,
          roleTitles: roleNames,
          mentionable: others
            .filter(({ id }) => id !== ctx.actor)
            .map(({ name, roles }) => ({
              name,
              roles: roles.map((role) => roleNames[role]).join(", "),
            })),
        }
      : null

  return (
    <AppFrame project={opened} current={toolPath(projectId, toolId)}>
      <ToolSheet
        topBar={{
          ...topBar,
          state,
          iteration: control?.iteration,
          control: controlFacts(control),
        }}
      >
        <RowComments comments={comments} tables={commentTablesOf(toolId)}>
          {record || can.write ? (
            <AcademyRecordApp>
              <RecordForm
                key="now"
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
                notes={marks.map((mark) => (
                  <ChangedDataNote
                    key={mark.id}
                    projectId={projectId}
                    mark={mark}
                  />
                ))}
              />
            </AcademyRecordApp>
          ) : (
            <EmptyState drawing="gear" title="Not started yet" />
          )}
          {comments && <RecordComments {...comments} />}
        </RowComments>
      </ToolSheet>
    </AppFrame>
  )
}
