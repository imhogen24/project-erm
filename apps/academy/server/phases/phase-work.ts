import { createHash } from "node:crypto"

import type { Transaction } from "@imhogen/engine/audit"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { NOT_AN_OPTION } from "@imhogen/engine/fields/own-rows"
import type { Reader } from "@imhogen/engine/permissions"
import type { ToolState } from "@imhogen/engine/projects/projects"
import { inheritedValues } from "@imhogen/engine/records/inherited"
import { columns, type ToolRecord } from "@imhogen/engine/records/record"
import { wordsOfErrors } from "@imhogen/engine/records/error-words"
import { unmetOptionsFrom } from "@imhogen/engine/records/options-from"
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"
import {
  ValidationError,
  type FieldError,
} from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool, listTools } from "@imhogen/engine/tools/registry"
import { servesTrack } from "@imhogen/engine/workflow/tracks"
import { and, asc, eq, inArray, ne } from "drizzle-orm"

import type {
  CheckResult,
  FailedTest,
  PhaseResult,
  ResultFound,
} from "@/db/project-lists"
import { phaseReleases, toolRecords, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { withCopiedLists } from "@/lib/copied-lists"
import {
  allPass,
  countOf,
  dateRefusal,
  passRefusal,
  testPhases,
} from "@/lib/failed-tests"
import { followsGiven, withFollowedRows } from "@/lib/followed-rows"
import { tableOf, type ReleaseRow } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { limitedRowProblems } from "@/lib/limited-rows"
import {
  readsApprovedWork,
  approvedWorkShown,
  problemsIn,
  type Around,
} from "@/lib/live-values"
import { isOptionalScreen } from "@/lib/optional-screens"
import { checksOf, namedIn, type NamedScreen } from "@/lib/phase-checks"
import type { FirstMissing } from "@/lib/phase-missing"
import type { LimitsNow } from "@/lib/project-limits"
import { answerPlace } from "@/lib/project-paths"
import { isLastWorkbook } from "@/lib/project-routes"
import { isChapter } from "@/lib/thesis"
import { shownToolId } from "@/lib/tool-id"
import { limitsNow } from "@/server/limits/read-limits"
import { testPlanFor } from "@/server/test-plan/plan-state"
import { leftOutChapters } from "@/server/thesis/left-out"
import { approvedWorkOf } from "@/server/thesis/approved-work"
import { hashOf } from "@/server/thesis/chapter-content"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredFrom } from "@/server/thesis/offered-work"
import { thesisWorkOf } from "@/server/thesis/reviewed-chapters"

import { answersNow } from "./changed-fields"
import { followedContents, givenLists } from "./given-lists"
import { explanationsOf } from "./test-explanations"

export type ScreenWork = {
  toolId: string
  name: string
  state: ToolState
  recordId?: string
  // How many answers are still wrong or empty.
  wrong: number
  // The first of them, for a link that leads to it.
  first?: FirstMissing
}

export type ReleaseAnswer = ReleaseRow & { isChecked: boolean }

export type WorkResult = ResultFound & { result: PhaseResult }

export type PhaseWork = {
  screens: ScreenWork[]
  // The wrong answers that are counted there, of each screen that has a record.
  wrongAnswers: ReadonlyMap<string, WrongAnswers>
  checks: CheckResult[]
  releases: ReleaseAnswer[]
  limits: LimitsNow
  // The bad result the screens say, if they say one.
  result?: WorkResult
  // The work as it is now. A signature counts while it still is this one.
  version: string
  // Ready for a full pass: every screen complete, every check passed, every release row
  // Yes.
  isComplete: boolean
  // The tests that failed or were not run, with the team's texts. Only of a workbook
  // that lists them.
  tests: FailedTest[]
  // Why it is not ready for a thesis-only pass with those tests, but for the date
  // (whyNoPass).
  passRefusal?: string
}

// Whether a workbook lists its failed tests, so that its team may ask for a
// thesis-only pass with them.
export const listsTests = (workbook: Workbook) =>
  testPhases.includes(workbook) && gateOf(workbook).failedTests !== undefined

// Why a team may not ask for a thesis-only pass with failed tests now, or nothing.
export const whyNoPass = (
  workbook: Workbook,
  work: PhaseWork,
  targetDate: string | undefined,
  now: Date
): string | undefined =>
  (listsTests(workbook) ? dateRefusal(targetDate, now) : undefined) ??
  work.passRefusal

// The bad result a submission is decided by: the tests that still fail, when the team
// asked for a thesis-only pass with them, or else what the screens say. None once every
// check passes, because a limit was changed meanwhile.
export function resultInReview(
  submission: { asksThesisOnly: boolean } | undefined,
  { checks, tests, result }: PhaseWork
): WorkResult | undefined {
  if (!submission?.asksThesisOnly) {
    return result
  }

  const [first] = tests

  return first && !allPass(checks)
    ? { result: "tests_failed", found: countOf(tests), screen: first.screen }
    : undefined
}

type PhaseOf = {
  projectId: string
  track: ServiceTrack
  workbook: Workbook
}

// The screens of a phase, in the order the menu lists them.
export const screensOf = ({ track, workbook }: Omit<PhaseOf, "projectId">) =>
  listTools()
    .filter((tool) => tool.workbook === workbook && servesTrack(tool, track))
    .map(({ id, name }) => ({ toolId: id, name }))

// The same without the chapters of the thesis that this project leaves out and without
// the optional screens: the phase is complete without them.
export async function neededScreensOf(database: Reader, of: PhaseOf) {
  const leftOut = await leftOutChapters(database, of)

  return screensOf(of).filter(
    ({ toolId }) => !leftOut.has(toolId) && !isOptionalScreen(toolId)
  )
}

// The IDs of its optional screens.
export const optionalScreensOf = (of: Omit<PhaseOf, "projectId">): string[] =>
  screensOf(of).flatMap(({ toolId }) =>
    isOptionalScreen(toolId) ? [toolId] : []
  )

// The records of a phase's screens, without a void one and those of the chapters that
// are left out. With `hold` they stay as they are until the transaction ends, locked in
// the order of their ids as the engine does.
export async function recordsOf(
  database: Reader,
  { projectId, track, workbook }: PhaseOf,
  { hold = false }: { hold?: boolean } = {}
): Promise<ToolRecord[]> {
  const screens = await neededScreensOf(database, {
    projectId,
    track,
    workbook,
  })

  const found = database
    .select(columns)
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(
          toolRecords.toolId,
          screens.map(({ toolId }) => toolId)
        ),
        ne(toolRecords.state, "void")
      )
    )
    .orderBy(asc(toolRecords.id))

  return hold ? found.for("update") : found
}

const cellOf = ({ field, row, column }: FieldError) =>
  [field, row, column].join(" ")

// Whether an error is only that an earlier phase dropped a picked row since, while the
// record's own copy of those rows still has it: the list the screen offers then. In
// `answers` the copy is that of today for a draft, and the kept one from a submission on.
function isOfferedByCopy(
  tool: ToolDefinition,
  answers: JsonObject,
  { field, row, column, message }: FieldError
): boolean {
  if (row === undefined || !message.endsWith(NOT_AN_OPTION)) {
    return false
  }

  const table = withCopiedLists(tool, tool, answers).fields.find(
    ({ key }) => key === field
  )

  const cell =
    table?.type === "table"
      ? table.columns.find(({ key }) => key === column)
      : undefined

  if (cell?.type !== "select" || !Array.isArray(cell.optionsFrom)) {
    return false
  }

  const offered = new Set(cell.options.map(idOfOption))
  const held = String(tableOf(answers, field)[row]?.[cell.key] ?? "")

  return picksOf(held).every((pick) => offered.has(pick))
}

// The wrong answers of a screen, one for each answer, with the values they were found in.
// `row` counts the rows of those values.
export type WrongAnswers = { errors: FieldError[]; values: JsonObject }

const placeIn = (
  fields: readonly { key: string }[],
  key: string | undefined
) => {
  const place = fields.findIndex((each) => each.key === key)

  return place === -1 ? fields.length : place
}

// In the order the screen has them: by field, what is wrong with a whole table before its
// rows, then by row and column.
function inOrder(tool: ToolDefinition, errors: FieldError[]): FieldError[] {
  const columnsOf = (key: string) => {
    const field = tool.fields.find((each) => each.key === key)

    return field?.type === "table" ? field.columns : []
  }

  return errors.toSorted(
    (one, other) =>
      placeIn(tool.fields, one.field) - placeIn(tool.fields, other.field) ||
      (one.row ?? -1) - (other.row ?? -1) ||
      placeIn(columnsOf(one.field), one.column) -
        placeIn(columnsOf(other.field), other.column)
  )
}

// What the screen says under one answer: the first thing that is wrong with a cell, and
// all that is wrong with a whole field or table in one message (lib/typed-problems.ts).
// "Required" says nothing beside another reason.
function asSaid(same: FieldError[]): FieldError {
  const [first] = same
  const messages = [...new Set(same.map(({ message }) => message))]
  const reasons = messages.filter((message) => message !== "Required")
  const said = reasons.length > 0 ? reasons : messages

  return {
    ...first!,
    message: first!.row === undefined ? said.join(" ") : said[0]!,
  }
}

// The same rules one record is submitted by, with every answer that is missing or wrong
// once. What is wrong beyond the fields' own rules, such as a week or a picked
// requirement that was removed, is there too while others are still empty. So is a table
// with fewer rows than the project's limit.
export async function wrongAnswersOf(
  transaction: Transaction,
  saved: ToolRecord,
  around: Around
): Promise<WrongAnswers> {
  const tool = getTool(saved.toolId)

  const record = tool
    ? {
        ...saved,
        payload: withFollowedRows(
          tool,
          saved.payload,
          around.records,
          around.approvedWork?.records,
          around.given
        ),
      }
    : saved

  const values = record.payload
  const answers = around.records[record.toolId] ?? values
  const short = limitedRowProblems(record.toolId, values, around.limits)

  try {
    await assertSubmittable(
      transaction,
      record,
      // Its hook would read the approved work again for each chapter or last-phase screen.
      isChapter(record.toolId) || readsApprovedWork(record.toolId)
        ? problemsIn(record.toolId, values, around)
        : undefined
    )

    return { errors: short, values }
  } catch (error) {
    if (error instanceof ValidationError) {
      const found = [
        // The app's own words come first, as on the screen.
        ...problemsIn(record.toolId, values, around),
        ...short,
        ...error.errors,
        ...(await unmetOptionsFrom(transaction, record)),
      ].filter((each) => !(tool && isOfferedByCopy(tool, answers, each)))

      const errors = [...Map.groupBy(found, cellOf).values()].map(asSaid)

      return { errors: tool ? inOrder(tool, errors) : errors, values }
    }

    throw error
  }
}

// The first one, with its name as Check completeness has it.
function firstOf(
  toolId: string,
  wrong: WrongAnswers | undefined
): FirstMissing | undefined {
  const [error] = wrong?.errors ?? []

  if (!wrong || !error) {
    return undefined
  }

  const [name] = wordsOfErrors(getTool(toolId)?.fields ?? [], wrong.values, [
    error,
  ])

  return { place: answerPlace(error), name: name ?? error.field }
}

// How many they are, as the phase page counts them.
export const wrongAnswers = async (
  ...of: Parameters<typeof wrongAnswersOf>
): Promise<number> => (await wrongAnswersOf(...of)).errors.length

type Answer = { item: string; isChecked: boolean; revision: number }

// Made of the saved version of each record and of each answer to the release
// list, of the team's texts about failed tests, and in the last phase of what each chapter
// holds and what its screens show, approved work of other phases included. So are the
// rows of a table that follows a list no screen holds (followedContents). Saving the same
// values changes none.
function versionOf(
  records: readonly ToolRecord[],
  answers: readonly Answer[],
  explanations: readonly { testId: string; revision: number }[],
  contents: readonly string[]
) {
  const parts = [
    ...records.map(({ id, updatedAt }) => `${id} ${updatedAt.toISOString()}`),
    ...answers.map(
      ({ item, isChecked, revision }) => `${item} ${isChecked} ${revision}`
    ),
    ...explanations.map(({ testId, revision }) => `test ${testId} ${revision}`),
    ...contents,
  ]

  return createHash("sha256").update(parts.toSorted().join("\n")).digest("hex")
}

const byScreen = (records: readonly ToolRecord[]) =>
  Object.fromEntries(records.map(({ toolId, payload }) => [toolId, payload]))

// The bad result of a phase as its records are.
export function resultOf(
  workbook: Workbook,
  records: readonly ToolRecord[],
  screens: readonly NamedScreen[]
): WorkResult | undefined {
  const named = gateOf(workbook).result?.(byScreen(records))

  return named && { ...named, screen: namedIn(screens, named.screen) }
}

// Everything a phase is judged by, worked out afresh from what is saved. The
// page shows it, and signing, submitting and approving each call it again. With
// `hold`, the records stay as they are until the transaction ends. A phase that is not open shows nothing
// of a draft an earlier route left there: `isOpened` is false for it.
export async function workOf(
  transaction: Transaction,
  { projectId, track, workbook }: PhaseOf,
  {
    hold = false,
    isOpened = true,
    // Those kept with the approval of a phase that is approved. The others follow
    // the limits as they are now.
    keptLimits,
  }: { hold?: boolean; isOpened?: boolean; keptLimits?: LimitsNow } = {}
): Promise<PhaseWork> {
  const screens = await neededScreensOf(transaction, {
    projectId,
    track,
    workbook,
  })

  const saved = isOpened
    ? await recordsOf(transaction, { projectId, track, workbook }, { hold })
    : []

  const stored = await transaction
    .select()
    .from(phaseReleases)
    .where(
      and(
        eq(phaseReleases.projectId, projectId),
        eq(phaseReleases.workbook, workbook)
      )
    )

  const limits = keptLimits ?? (await limitsNow(transaction, projectId))

  // A draft counts with what it copies from an earlier phase, as it is there now.
  // Once the phase is open, a screen with no record yet still has its inherited values
  // (such as P4.1's unit operations from P3.1).
  const answers: Record<string, JsonObject> = Object.fromEntries(
    await answersNow(transaction, saved)
  )

  if (isOpened) {
    for (const { toolId } of screens) {
      if (answers[toolId] === undefined) {
        const inherited = await inheritedValues(transaction, {
          projectId,
          toolId,
          cycle: 1,
        })

        if (Object.keys(inherited).length > 0) {
          answers[toolId] = inherited
        }
      }
    }
  }

  const lists = isOpened
    ? await givenLists(transaction, {
        projectId,
        toolIds: screens.map(({ toolId }) => toolId),
      })
    : {}

  // The checks see the rows of such a table as the screen shows them.
  for (const [toolId, payload] of Object.entries(answers)) {
    const tool = getTool(toolId)

    if (lists.given && tool && followsGiven(tool)) {
      answers[toolId] = withFollowedRows(
        tool,
        payload,
        answers,
        undefined,
        lists.given
      )
    }
  }

  const records = saved.map((record) => ({
    ...record,
    payload: answers[record.toolId] ?? record.payload,
  }))

  const plan = await testPlanFor(transaction, { projectId, workbook }, answers)

  const approvedWork =
    isLastWorkbook(workbook) && isOpened
      ? await approvedWorkForLastPhase(transaction, {
          id: projectId,
          serviceTrack: track,
        })
      : undefined

  const around: Around = {
    records: answers,
    limits,
    ...(approvedWork && { approvedWork }),
    ...plan,
    ...lists,
  }

  const judged: ScreenWork[] = []
  const wrongOf = new Map<string, WrongAnswers>()

  // Read once for all the chapters of a thesis.
  const approved = records.some(({ toolId }) => isChapter(toolId))
    ? await approvedWorkOf(transaction, { id: projectId, serviceTrack: track })
    : []

  for (const screen of screens) {
    const record = records.find(({ toolId }) => toolId === screen.toolId)

    // A void record was left out above.
    const state = record && record.state !== "void" ? record.state : undefined

    if (record) {
      wrongOf.set(
        screen.toolId,
        await wrongAnswersOf(transaction, record, {
          ...around,
          offered: offeredFrom(approved, screen.toolId),
        })
      )
    }

    judged.push({
      ...screen,
      state: state ?? "notStarted",
      recordId: record?.id,
      wrong: wrongOf.get(screen.toolId)?.errors.length ?? 0,
      first: firstOf(screen.toolId, wrongOf.get(screen.toolId)),
    })
  }

  // Of one that has not opened only which chapters it needs is known.
  const thesis = !isLastWorkbook(workbook)
    ? undefined
    : isOpened
      ? await thesisWorkOf(transaction, { id: projectId, serviceTrack: track })
      : {
          summary: {
            chapters: screens.flatMap(({ toolId }) =>
              isChapter(toolId)
                ? [{ id: shownToolId(toolId), isApproved: false }]
                : []
            ),
            feedback: [],
          },
          contents: [],
        }

  // Approved work that a screen shows ends the signatures when it changes, as the picks
  // of a chapter do.
  const shown = !approvedWork
    ? []
    : screens.flatMap(({ toolId }) => {
        const values = approvedWorkShown(toolId, answers[toolId] ?? {}, around)

        return values ? [`${toolId} ${hashOf(values)}`] : []
      })

  const checks = checksOf(workbook, answers, limits, screens, {
    thesis: thesis?.summary,
    approvedWork,
    ...plan,
    ...lists,
  })

  const gate = gateOf(workbook)

  const explanations = await explanationsOf(transaction, {
    projectId,
    workbook,
  })

  const failed =
    isOpened && listsTests(workbook)
      ? gate.failedTests!({ records: answers, limits })
      : []

  const tests = failed.map(({ screen, ...test }): FailedTest => {
    const texts = explanations.find(({ testId }) => testId === test.id)

    return {
      ...test,
      screen: namedIn(screens, screen),
      ...(texts && { why: texts.why, next: texts.next }),
    }
  })

  const releases = gate.releases.map((row) => ({
    ...row,
    isChecked: stored.some(
      ({ item, isChecked }) => item === row.id && isChecked
    ),
  }))

  const isFilledIn =
    judged.length > 0 &&
    judged.every(({ state, wrong }) => state !== "notStarted" && !wrong) &&
    releases.every(({ isChecked }) => isChecked)

  return {
    screens: judged,
    wrongAnswers: wrongOf,
    checks,
    releases,
    limits,
    result: resultOf(workbook, records, screens),
    version: versionOf(records, stored, explanations, [
      ...(thesis?.contents ?? []),
      ...shown,
      ...followedContents(saved, lists.given),
    ]),
    isComplete: isFilledIn && allPass(checks),
    tests,
    passRefusal: passRefusal({
      listsTests: listsTests(workbook),
      isFilledIn,
      checks,
      mayStillFail: gate.checks.flatMap(({ id, mayStillFail }) =>
        mayStillFail ? [id] : []
      ),
      tests,
    }),
  }
}
