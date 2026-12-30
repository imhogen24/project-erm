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
import { StepButtons } from "@imhogen/ui/components/step-buttons"
import { ToolSheet } from "@imhogen/ui/components/tool-sheet"
import { controlFacts } from "@imhogen/ui/lib/control-facts"
import { shownThreads } from "@imhogen/ui/lib/shown-threads"
import { AppFrame } from "@/components/app-frame"
import { LookToolHead } from "@/components/look/tool-head"
import { LookPart } from "@/components/look/part"
import { ScreenSkeleton } from "@/components/phases/phase-skeleton"
import { AcademyRecordApp } from "@/components/tools/record-app"
import { ChangedDataNote } from "@/components/tools/changed-data-note"
import { CheckWithAi } from "@/components/tools/check-with-ai"
import { ExportMenu } from "@/components/tools/export-menu"
import { ImportData } from "@/components/tools/import-data"
import { ScreenAiBox } from "@/components/tools/screen-ai-box"
import {
  ScreenAiProvider,
  ScreenRecordForm,
} from "@/components/tools/screen-ai-context"
import { ChapterReview } from "@/components/thesis/chapter-review-box"
import { ChapterSuggestions } from "@/components/thesis/chapter-suggestions"
import { DraftWithAi } from "@/components/thesis/draft-with-ai"
import { SlidesDownload } from "@/components/slides/slides-download"
import { TestPlan } from "@/components/test-plan/test-plan-box"
import { ThesisLimitations } from "@/components/thesis/limitations"
import { ShowMissing } from "@/components/tools/show-missing"
import { VersionNote } from "@/components/tools/version-note"
import {
  projectPath,
  recordDataPath,
  recordXlsxPath,
  screenPdfPath,
  toolPath,
  versionPath,
} from "@/lib/project-paths"
import type { JsonObject } from "@/db/schema"
import { faceInitials } from "@/lib/face-initials"
import { phaseOfRoute, routes } from "@/lib/project-routes"
import { isOpenPhase } from "@/lib/project-work"
import {
  enterProject,
  myContext,
  orNotFound,
  type EnteredProject,
} from "@/lib/projects"
import { roleNames } from "@/lib/role-names"
import { writtenSlides } from "@/lib/slides"
import { draftedPhasesLine } from "@/lib/sourced-suggestions"
import { draftedChapter, isChapter, isMarked } from "@/lib/thesis"
import { CHAPTER_SHEET_ID } from "@/lib/thesis-page"
import { DOE_PLAN, isSlides, toolTitle } from "@/lib/tool-id"
// The tools, before one is looked up.
import "@/lib/tools"
import { screenAiRights } from "@/server/ai-check/access"
import { readScreenAi } from "@/server/ai-check/read-box"
import { readMissingAnswer } from "@/server/phases/missing-answer"
import { marksOnScreen } from "@/server/phases/read-marks"
import { readShownScreen } from "@/server/phases/shown-screen"
import { startingValues } from "@/server/phases/starting-values"
import { readTestPlan } from "@/server/test-plan/read-plan"
import { readDraftSuggestions } from "@/server/thesis/draft/read-draft-suggestions"
import { limitationsOf } from "@/server/thesis/limitations"
import { readChapterReview } from "@/server/thesis/read-review"
import { includesImport } from "@/server/workspaces/data-import"

import { saveDraftAction } from "./actions"
import { acceptScreenAiAction, dismissScreenAiAction } from "./ai-actions"
import { addCommentAction, resolveCommentAction } from "./comment-actions"
import { checkImportAction, saveImportAction } from "./import-actions"

type Shown = Extract<
  Awaited<ReturnType<typeof readShownScreen>>,
  { screen: unknown }
>

// What stands under the name of a screen: what must be known before typing, the record,
// and the comments on it.
async function Screen({
  entered,
  toolId,
  shown,
  now,
  values,
  seesAi,
  missingAt,
}: {
  entered: EnteredProject
  toolId: string
  shown: Shown
  now: Shown["screen"]
  values: JsonObject
  seesAi: boolean
  // The answer the screen was opened for, as its address has it.
  missingAt?: string
}) {
  const { project } = entered
  const projectId = project.id
  const { tool, phase } = shown
  const { record, state, cycle, can } = now
  const ctx = await myContext()
  const isPhaseOpen = isOpenPhase(shown.standing.state)

  const [threads, noComment, others, sentBack, marks, limitations, missing] =
    await Promise.all([
      record && listComments({ ctx, input: { recordId: record.id } }),
      whyNoComment(ctx.database, ctx.actor, { projectId, toolId }),
      record ? mentionable(ctx.database, { projectId, toolId }) : [],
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
      missingAt === undefined
        ? undefined
        : readMissingAnswer({
            ctx,
            input: {
              projectId,
              track: project.serviceTrack,
              phase,
              toolId,
              place: missingAt,
            },
          }),
    ])

  const review = isChapter(toolId)
    ? await readChapterReview({
        ctx,
        input: { projectId, toolId, shown: { updatedAt: record?.updatedAt } },
      })
    : undefined

  // A chapter or the slides, which are drafted from approved work.
  const hasDrafts = isChapter(toolId) || isSlides(toolId)

  const drafts = hasDrafts
    ? await readDraftSuggestions({
        database: ctx.database,
        actor: ctx.actor,
        opened: entered,
        toolId,
        recordId: record?.id,
        payload: record?.payload,
        isPhaseOpen,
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

  const comments =
    record && threads
      ? {
          recordId: record.id,
          threads: shownThreads(threads, faceInitials),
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

  const sheetContent =
    record || can.write ? (
      <AcademyRecordApp around={shown.around}>
        <ScreenRecordForm
          tool={tool}
          projectId={projectId}
          cycle={cycle}
          // SAFETY: a saved payload was checked against the tool's
          // definition when it was written, and a starting one is made of
          // its fields.
          values={values as FormValues}
          recordId={record?.id}
          updatedAt={record?.updatedAt.toISOString()}
          canWrite={can.write}
          canApprove={false}
          signable={[]}
          save={saveDraftAction}
          // The supervisor's words when they sent the whole phase back.
          sentBack={sentBack || undefined}
          openForChange={shown.standing.changeReason}
          missing={missing}
          notes={
            <>
              {marks.map((mark) => (
                <ChangedDataNote
                  key={mark.id}
                  projectId={projectId}
                  mark={mark}
                />
              ))}
              {seesAi && <ScreenAiBox />}
            </>
          }
        />
      </AcademyRecordApp>
    ) : (
      <EmptyState drawing="gear" title="Not started yet" />
    )

  return (
    <>
      {review && (
        <ChapterReview projectId={projectId} toolId={toolId} shown={review} />
      )}
      {hasDrafts && (
        <ChapterSuggestions
          projectId={projectId}
          toolId={toolId}
          sheetId={CHAPTER_SHEET_ID}
          box={drafts?.box}
        />
      )}
      {testPlan && <TestPlan projectId={projectId} shown={testPlan} />}
      <RowComments comments={comments} tables={commentTablesOf(toolId)}>
        {hasDrafts ? (
          <div id={CHAPTER_SHEET_ID} tabIndex={-1} className="outline-none">
            {sheetContent}
          </div>
        ) : (
          sheetContent
        )}
        {missing && <ShowMissing {...missing} />}
        {limitations && (
          <ThesisLimitations projectId={projectId} limitations={limitations} />
        )}
        {comments && <RecordComments {...comments} />}
      </RowComments>
    </>
  )
}

// One screen of a phase, whichever it is: its state and document control, its
// fields, and the comments on it. A whole phase is submitted and approved, never
// one screen, so there is no such button here. With `?version=1` it is the screen as it
// was in that earlier version of its phase, only to read. With `?missing=` it opens at that
// answer (missingAnswerPath).
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; toolId: string }>
  searchParams: Promise<{
    version?: string | string[]
    missing?: string | string[]
  }>
}) {
  const { projectId, toolId } = await params
  const opened = await enterProject(projectId)
  const { project } = opened
  const ctx = await myContext()
  const { version, missing } = await searchParams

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

  const head = {
    title: toolTitle({ toolId, name: tool.name }),
    back: { href: projectPath(projectId), name: "Overview" },
    project: {
      name: project.name,
      route: routes[project.serviceTrack].name,
      code: project.requestId,
    },
    iteration: control?.iteration,
    control: controlFacts(control),
    // Nothing to download until someone started it.
    exportMenu: recordId && (
      <ExportMenu
        choices={[
          {
            name: "PDF",
            href: screenPdfPath({
              projectId,
              toolId,
              recordId,
              version: shown.version?.number,
            }),
          },
          {
            name: "Excel",
            href: recordXlsxPath(recordId, shown.version?.number),
          },
          {
            name: "Data (JSON)",
            href: recordDataPath(recordId, shown.version?.number),
          },
        ]}
      />
    ),
  }

  if (shown.version) {
    const { number, approvedAt, isThesisOnly } = shown.version

    return (
      <AppFrame project={opened} current={toolPath(projectId, toolId)}>
        <ToolSheet head={<LookToolHead {...head} state="locked" />}>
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

  const { record, state, can } = shown.screen

  const start =
    record || !can.write ? {} : await startingValues(ctx, { projectId, toolId })

  // Also after it was sent back or opened for a change. The same for every AI helper here.
  const isPhaseOpen = isOpenPhase(shown.standing.state)

  // The phases a draft is made from, none for the whole project.
  const draftedFrom = isSlides(toolId) ? [] : draftedChapter(toolId)?.from

  const draftRights = draftedFrom
    ? await screenAiRights(ctx.database, {
        projectId,
        actor: ctx.actor,
        roles: opened.roles,
        isPhaseOpen,
        isProjectActive: project.status === "active",
        hasRules: can.write,
      })
    : undefined

  const draftWithAi = draftRights?.mayAsk && draftedFrom && (
    <DraftWithAi
      projectId={projectId}
      toolId={toolId}
      sentLine={draftedPhasesLine(
        draftedFrom.flatMap(
          (workbook) => phaseOfRoute(project.serviceTrack, workbook) ?? []
        )
      )}
    />
  )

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

  const screenAi = await readScreenAi(ctx.database, {
    projectId,
    toolId,
    actor: ctx.actor,
    roles: opened.roles,
    isPhaseOpen,
    isProjectActive: project.status === "active",
  })

  const checkWithAi = screenAi.mayAsk && (
    <CheckWithAi
      projectId={projectId}
      toolId={toolId}
      sentText={screenAi.sentText}
    />
  )

  // Everyone on the project may download them, once there is one.
  const downloadSlides = isSlides(toolId) &&
    writtenSlides(record?.payload).length > 0 && (
      <SlidesDownload projectId={projectId} />
    )

  const buttons =
    can.write || downloadSlides || draftWithAi || checkWithAi || importData ? (
      <>
        {can.write && <StepButtons />}
        {downloadSlides}
        {draftWithAi}
        {checkWithAi}
        {importData}
      </>
    ) : undefined

  const values = { ...start, ...shown.values }

  const page = (
    <AppFrame project={opened} current={toolPath(projectId, toolId)}>
      <ToolSheet
        head={<LookToolHead {...head} state={state} action={buttons} />}
      >
        <LookPart
          ghost={<ScreenSkeleton />}
          read={() =>
            Screen({
              entered: opened,
              toolId,
              shown,
              now: shown.screen,
              values,
              seesAi: screenAi.maySee,
              missingAt: missing && [missing].flat().join(),
            })
          }
        />
      </ToolSheet>
    </AppFrame>
  )

  return screenAi.maySee ? (
    <ScreenAiProvider
      projectId={projectId}
      tool={tool}
      around={shown.around}
      values={values}
      stored={screenAi.stored}
      isWriting={can.write}
      mayDecide={screenAi.mayDecide}
      recordId={record?.id}
      updatedAt={record?.updatedAt.toISOString()}
      dismiss={dismissScreenAiAction}
      accept={acceptScreenAiAction}
    >
      {page}
    </ScreenAiProvider>
  ) : (
    page
  )
}
