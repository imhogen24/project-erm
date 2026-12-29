import { commentTablesOf } from "@imhogen/engine/comments/comment-rows"
import { listComments, whyNoComment } from "@imhogen/engine/comments/comments"
import { mentionable } from "@imhogen/engine/comments/mentionable"
import type { FormValues } from "@imhogen/engine/fields/values"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { redirect } from "next/navigation"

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
import { CheckWithAi } from "@/components/tools/check-with-ai"
import { ImportData } from "@/components/tools/import-data"
import { ScreenAiProvider } from "@/components/tools/screen-ai-context"
import { ScreenRecordForm } from "@/components/tools/screen-record-form"
import { ChapterReview } from "@/components/thesis/chapter-review-box"
import { TestPlan } from "@/components/test-plan/test-plan-box"
import { ThesisLimitations } from "@/components/thesis/limitations"
import { VersionNote } from "@/components/tools/version-note"
import {
  projectPath,
  recordDataPath,
  screenPdfPath,
  toolPath,
  versionPath,
} from "@/lib/project-paths"
import { shownAiCheckOf } from "@/lib/ai-checks"
import { routes } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { roleNames } from "@/lib/role-names"
import { isChapter, isMarked } from "@/lib/thesis"
import { DOE_PLAN, toolTitle } from "@/lib/tool-id"
// The tools, before one is looked up.
import "@/lib/tools"
import { marksOnScreen } from "@/server/phases/read-marks"
import { readShownScreen } from "@/server/phases/shown-screen"
import { startingValues } from "@/server/phases/starting-values"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { limitationsOf } from "@/server/thesis/limitations"
import { readChapterReview } from "@/server/thesis/read-review"
import { screenAiAccessOf } from "@/server/ai-check/access"
import { pendingShownSuggestions } from "@/server/ai-check/shown"
import { includesImport } from "@/server/workspaces/data-import"

import { saveDraftAction } from "./actions"
import {
  acceptScreenSuggestionAction,
  rejectScreenSuggestionAction,
  waitingScreenSuggestionsAction,
} from "./ai-actions"
import { addCommentAction, resolveCommentAction } from "./comment-actions"
import { checkImportAction, saveImportAction } from "./import-actions"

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
  const ctx = await myContext()
  const { version } = await searchParams

  const shown = await orNotFound(
    readShownScreen({
      ctx,
      // Asked for twice, it is no version.
      input: { projectId, toolId, version: version && [version].flat().join() },
    })
  )

  // Its phase has not opened.
  if (!shown) {
    redirect(projectPath(projectId))
  }

  const { tool, phase, control, recordId } = shown

  const topBar = {
    title: toolTitle({ toolId, name: tool.name }),
    projectHref: projectPath(projectId),
    projectName: project.name,
    tier: routes[project.serviceTrack].name,
    requestId: project.requestId,
    iteration: control?.iteration,
    control: controlFacts(control),
    // Nothing to download until someone started it.
    exportHref:
      recordId &&
      screenPdfPath({
        projectId,
        toolId,
        recordId,
        version: shown.version?.number,
      }),
    dataHref: recordId && recordDataPath(recordId, shown.version?.number),
  }

  if (shown.version) {
    const { number, approvedAt, isThesisOnly } = shown.version

    return (
      <AppFrame project={opened} current={toolPath(projectId, toolId)}>
        <ToolSheet topBar={{ ...topBar, state: "locked" }}>
          <VersionNote
            number={number}
            approvedAt={approvedAt}
            isThesisOnly={isThesisOnly}
            backTo={versionPath(projectId, phase.workbook, number)}
          />
          <AcademyRecordApp isKept around={shown.around}>
            <RecordForm
              // Another version is another sheet, though on the same page.
              key={number}
              tool={tool}
              projectId={projectId}
              cycle={1}
              // SAFETY: a saved payload was checked against the tool's
              // definition when it was written.
              values={shown.values as FormValues}
              recordId={recordId}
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

  const { record, state, cycle, can } = shown.screen

  const [threads, noComment, others, start, sentBack, marks, limitations] =
    await Promise.all([
      record && listComments({ ctx, input: { recordId: record.id } }),
      whyNoComment(ctx.database, ctx.actor, { projectId, toolId }),
      record ? mentionable(ctx.database, { projectId, toolId }) : [],
      record || !can.write ? {} : startingValues(ctx, { projectId, toolId }),
      record &&
        state !== "notStarted" &&
        sentBackReason(ctx.database, { id: record.id, state }),
      marksOnScreen(ctx.database, {
        projectId,
        track: project.serviceTrack,
        workbook: phase.workbook,
        toolId,
      }),
      isMarked(toolId, "L") ? limitationsOf(ctx.database, project) : undefined,
    ])

  const review = isChapter(toolId)
    ? await readChapterReview({
        ctx,
        input: { projectId, toolId, shown: { updatedAt: record?.updatedAt } },
      })
    : undefined

  const testPlan =
    toolId === DOE_PLAN
      ? await readTestPlan({
          ctx,
          // The hash a decision is sent with is of the sheet under the box.
          input: { projectId, shown: { payload: record?.payload } },
        })
      : undefined

  // Only for whoever can type here now, on a plan that includes it.
  const importData = can.write &&
    (await includesImport(ctx.database, projectId)) && (
      <ImportData
        projectId={projectId}
        toolId={toolId}
        check={checkImportAction}
        save={saveImportAction}
      />
    )

  const whatIsSent = shownAiCheckOf(toolId)?.rule.whatIsSent

  const aiAccess = whatIsSent
    ? await screenAiAccessOf(ctx.database, {
        opened,
        actor: ctx.actor,
        toolId,
      })
    : undefined

  const initialSuggestions =
    whatIsSent && aiAccess?.maySee
      ? await pendingShownSuggestions(ctx.database, { projectId, toolId })
      : []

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

  // SAFETY: a saved payload was checked against the tool's definition when it was
  // written, and a starting one is made of its fields.
  const initialValues = { ...start, ...shown.values } as FormValues

  const topAction =
    aiAccess?.mayAsk || importData ? (
      <>
        {aiAccess?.mayAsk && <CheckWithAi />}
        {importData}
      </>
    ) : undefined

  const markNotes = marks.map((mark) => (
    <ChangedDataNote key={mark.id} projectId={projectId} mark={mark} />
  ))

  const sheet = (
    <ToolSheet topBar={{ ...topBar, state, action: topAction }}>
      {review && (
        <ChapterReview projectId={projectId} toolId={toolId} shown={review} />
      )}
      {testPlan && <TestPlan projectId={projectId} shown={testPlan} />}
      <RowComments comments={comments} tables={commentTablesOf(toolId)}>
        {record || can.write ? (
          <AcademyRecordApp around={shown.around}>
            {whatIsSent && aiAccess ? (
              <ScreenRecordForm
                tool={tool}
                projectId={projectId}
                cycle={cycle}
                canWrite={can.write}
                save={saveDraftAction}
                sentBack={sentBack || undefined}
                openForChange={shown.standing.changeReason}
                notes={markNotes}
              />
            ) : (
              <RecordForm
                // Whoever only reads gets a new sheet once the record changed, as
                // the form keeps the answers it began with. For a student it stays,
                // so a save never takes away what they are typing.
                key={can.write ? "now" : record?.updatedAt.toISOString()}
                tool={tool}
                projectId={projectId}
                cycle={cycle}
                // SAFETY: a saved payload was checked against the tool's
                // definition when it was written, and a starting one is made of
                // its fields.
                values={initialValues}
                recordId={record?.id}
                updatedAt={record?.updatedAt.toISOString()}
                canWrite={can.write}
                canApprove={false}
                signable={[]}
                save={saveDraftAction}
                // The supervisor's words when they sent the whole phase back.
                sentBack={sentBack || undefined}
                openForChange={shown.standing.changeReason}
                notes={markNotes}
              />
            )}
          </AcademyRecordApp>
        ) : (
          <EmptyState drawing="gear" title="Not started yet" />
        )}
        {limitations && (
          <ThesisLimitations projectId={projectId} limitations={limitations} />
        )}
        {comments && <RecordComments {...comments} />}
      </RowComments>
    </ToolSheet>
  )

  return (
    <AppFrame project={opened} current={toolPath(projectId, toolId)}>
      {whatIsSent && aiAccess ? (
        <ScreenAiProvider
          projectId={projectId}
          toolId={toolId}
          mayAsk={aiAccess.mayAsk}
          mayDecide={aiAccess.mayDecide}
          whatIsSent={whatIsSent}
          initialSuggestions={initialSuggestions}
          initialValues={initialValues}
          initialRecordId={record?.id}
          initialUpdatedAt={record?.updatedAt.toISOString()}
          waitingAction={waitingScreenSuggestionsAction}
          acceptAction={acceptScreenSuggestionAction}
          rejectAction={rejectScreenSuggestionAction}
        >
          {sheet}
        </ScreenAiProvider>
      ) : (
        sheet
      )}
    </AppFrame>
  )
}
