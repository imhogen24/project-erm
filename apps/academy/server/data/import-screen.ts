import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import { assertMay, type ToolRecord } from "@imhogen/engine/records/record"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { refusal } from "@imhogen/engine/records/record-result"
import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import { files } from "@/db/schema"
import type { CheckAnswer, ImportReport, SaveAnswer } from "@/lib/import-data"
import { refusalOf } from "@/lib/refusal"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { startingValues } from "@/server/phases/starting-values"
import { writeRefusal } from "@/server/phases/write-refusal"
import { projectNotFound } from "@/server/projects/project-errors"
import { requireImport } from "@/server/workspaces/data-import"

import { answerChanges } from "./answer-changes"
import { answersOver } from "./import-answers"
import { readImportFile } from "./import-file"
import { toCorrectIn, type Mistakes } from "./to-correct"

type Screen = { projectId: string; toolId: string }

type CheckInput = Screen & {
  // The text of the file.
  content: string
}

type SaveInput = CheckInput & {
  fileName: string
  // When the record was last saved as the file was checked, or that there was none.
  updatedAt: string | null
}

type Asked<Input> = { ctx: ActionContext; input: Input }

// What the import may be refused with before anything of it is read, in the words the
// dialog shows.
class ImportRefusedError extends Error {}

class StaleImportError extends Error {}

const reasonLength = 200

// What an import would do, or has done, in the caller's transaction.
type Done = Omit<ImportReport, "toCorrect"> & {
  // Put in words only once the transaction has ended, so nobody waits for that.
  mistakes: Mistakes
  updatedAt: string | null
  saved?: ToolRecord
}

// The same refusals as typing on the screen has, then that of the plan.
async function mayImport(
  transaction: Transaction,
  actor: string,
  screen: Screen
) {
  const refused = await writeRefusal(transaction, actor, screen)

  if (refused !== undefined) {
    throw new RecordNotEditableError(refused)
  }

  await assertMay(transaction, actor, screen.projectId, screen.toolId, "write")
  await requireImport(transaction, screen.projectId)
}

// Made once: it is asked of every value in a file.
const someText = z.string()

// Every upload a file names, at any depth.
function uploadsNamed(value: JsonValue | undefined): string[] {
  const text = someText.safeParse(value)

  if (text.success) {
    const id = fileIdOf(text.data)

    return id === undefined ? [] : [id]
  }

  return value instanceof Object
    ? Object.values(value).flatMap(uploadsNamed)
    : []
}

// The name and the type of each of those that was uploaded to this project.
async function uploadsOf(
  transaction: Transaction,
  projectId: string,
  ...answers: JsonObject[]
): Promise<{
  names: ReadonlyMap<string, string>
  types: ReadonlyMap<string, string>
}> {
  const ids = [...new Set(answers.flatMap(uploadsNamed))]

  if (ids.length === 0) {
    return { names: new Map(), types: new Map() }
  }

  const found = await transaction
    .select({ id: files.id, name: files.name, type: files.contentType })
    .from(files)
    .where(and(inArray(files.id, ids), eq(files.projectId, projectId)))

  return {
    names: new Map(found.map(({ id, name }) => [id, name])),
    types: new Map(found.map(({ id, type }) => [id, type])),
  }
}

// Loads the file into the screen through its one way to save, and says what that did.
// The check and the save share all of it. What it wrote stays only if the caller's
// transaction does.
async function importInto(
  transaction: Transaction,
  { ctx, input }: Asked<CheckInput & { expected?: string | null }>
): Promise<Done> {
  const { projectId, toolId, content, expected } = input
  const screen = { projectId, toolId }
  const inside = { ...ctx, database: transaction }

  await mayImport(transaction, ctx.actor, screen)

  const read = () => readShownScreen({ ctx: inside, input: screen })
  const shown = await read()

  if (!shown || shown.version) {
    throw projectNotFound()
  }

  const { tool, live } = shown

  const file = readImportFile(content, {
    requestId: shown.project.requestId,
    tool,
  })

  if (file.problem !== undefined) {
    throw new ImportRefusedError(file.problem)
  }

  const { record } = shown.screen
  const updatedAt = record?.updatedAt.toISOString() ?? null

  if (expected !== undefined && expected !== updatedAt) {
    throw new StaleImportError()
  }

  // A screen nobody started begins with what its page shows then.
  const before = record
    ? shown.values
    : { ...(await startingValues(inside, screen)), ...shown.values }

  const uploads = await uploadsOf(
    transaction,
    projectId,
    file.data.payload,
    before
  )

  const { values, named, errors, notTaken } = answersOver({
    tool,
    current: { values: before, live },
    file: file.data,
    uploads: uploads.types,
  })

  let wrong = errors
  let saved: ToolRecord | undefined

  try {
    saved = await saveScreen({
      ctx: inside,
      input: { ...screen, values, expectedUpdatedAt: record?.updatedAt },
    })
  } catch (error) {
    if (!(error instanceof ValidationError)) {
      throw error
    }

    // Not with `push`, which cannot take as many as a file may have.
    wrong = [...errors, ...error.errors]
  }

  const mistakes = { tool, named, errors: wrong }

  // All or nothing, so there is no change to show beside a mistake.
  if (!saved || wrong.length > 0) {
    return { mistakes, changes: [], notTaken, updatedAt }
  }

  const after = await read()

  if (!after) {
    throw projectNotFound()
  }

  return {
    mistakes,
    changes: answerChanges(after.tool, {
      before: { values: before, files: uploads.names },
      // Whatever it holds now came from one of the two.
      after: { values: after.values, files: uploads.names },
    }),
    notTaken,
    updatedAt,
    saved,
  }
}

// Ends a transaction without keeping anything it wrote, and brings out what it found.
class NothingKept extends Error {
  readonly done: Done

  constructor(done: Done) {
    super("Nothing is kept")
    this.done = done
  }
}

// Runs `change`, which always ends in one of them, or in the import that stays.
async function reported(
  change: () => Promise<SaveAnswer>
): Promise<SaveAnswer> {
  try {
    return await change()
  } catch (error) {
    if (error instanceof NothingKept) {
      const { mistakes, changes, notTaken, updatedAt } = error.done

      return {
        status: "checked",
        toCorrect: toCorrectIn(mistakes),
        changes,
        notTaken,
        updatedAt,
      }
    }

    if (error instanceof StaleImportError) {
      return { status: "stale" }
    }

    if (error instanceof ImportRefusedError) {
      return { status: "refused", message: error.message }
    }

    const refused = error instanceof Error ? refusal(error) : undefined

    if (refused?.status === "stale") {
      return { status: "stale" }
    }

    const message =
      refused?.status === "error"
        ? refused.message
        : error instanceof Error
          ? refusalOf(error)?.message
          : undefined

    if (message === undefined) {
      throw error
    }

    return { status: "refused", message }
  }
}

// What loading the file would do. It is the real save in a transaction that is always
// rolled back, so its IDs, emptied cells and refusals are those of the save, and nothing
// of it stays.
export async function checkImport({
  ctx,
  input,
}: Asked<CheckInput>): Promise<CheckAnswer> {
  const answer = await reported(() =>
    ctx.database.transaction(async (transaction) => {
      throw new NothingKept(await importInto(transaction, { ctx, input }))
    })
  )

  if (answer.status === "saved") {
    throw new Error("A check never saves")
  }

  return answer
}

// Loads the file, if the screen is still the one it was checked against. A file with a
// mistake, or that changes nothing, saves nothing and gets the answer of a check.
export async function saveImport({
  ctx,
  input: { fileName, updatedAt, ...input },
}: Asked<SaveInput>): Promise<SaveAnswer> {
  return reported(() =>
    ctx.database.transaction(async (transaction) => {
      const done = await importInto(transaction, {
        ctx,
        input: { ...input, expected: updatedAt },
      })

      if (!done.saved || done.changes.length === 0) {
        throw new NothingKept(done)
      }

      await writeAudit(
        transaction,
        {
          recordId: done.saved.id,
          projectId: input.projectId,
          actor: ctx.actor,
          action: "updated",
          reason: `Imported from ${fileName}`.slice(0, reasonLength),
        },
        [{ field: "import", oldValue: null, newValue: fileName }]
      )

      return { status: "saved" }
    })
  )
}
