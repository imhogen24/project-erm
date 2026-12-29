import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError, isEngineError } from "@imhogen/engine/errors"

import { aiSuggestions } from "@/db/schema"
import { formOf } from "@/lib/minutes/forms"
import {
  LONGEST_TRANSCRIPT,
  suggestionMessages,
} from "@/lib/minutes/suggestions"
import { AiError } from "@/server/ai/ai-error"
import { currentAi, type AiProvider } from "@/server/ai/provider"
import { aiMessages, endRequest, startRequest } from "@/server/ai/requests"
import { suggestionsFor } from "@/server/ai/suggestions"
import { assertPlanIncludes } from "@/server/workspaces/plan-includes"

import { whyShut } from "./access"
import { changeFinal, type InFinal, type OneMinutes } from "./change-final"
import { linkTargets } from "./link-targets"
import { StaleMinutesError } from "./minutes-errors"
import { minutesPeople, namesOf, rolesInFull } from "./minutes-people"
import { linkNamesOf, valuesOf, withRows } from "./minutes-values"
import { asStudent, assertStudent } from "./student-only"
import { checkedSuggestions } from "./suggestion-checks"
import { INSTRUCTIONS, suggestionSchema } from "./suggestion-schema"
import { materialOf, namedIn, type Material } from "./suggestion-text"

export type AskInput = OneMinutes & {
  // The copy the person sees.
  expectedSavedAt: Date
  transcript: string
}

// The transcript that was sent is wrong, which the dialog says under the field.
export class TranscriptError extends EngineError {
  constructor() {
    super("INVALID_INPUT", suggestionMessages.tooLong)
  }
}

export const couldNotBeMade = () =>
  new EngineError("INVALID_STATE", aiMessages.failed)

// Whoever asks is a student, and the draft is there and still one.
function assertOpenDraft({ doer, minutes, ...inside }: InFinal) {
  assertStudent(doer)

  const shut = whyShut(inside)

  if (shut) {
    throw shut
  }

  if (minutes.state !== "draft") {
    throw new EngineError("INVALID_STATE", suggestionMessages.final)
  }
}

type Started = { requestId: string; material: Material; read: JsonObject }

// Checks everything and writes the request down as running. changeFinal locks the
// project, so of two people who ask at once only one starts.
const start = (
  ctx: ActionContext,
  { expectedSavedAt, transcript, ...input }: AskInput,
  model: string,
  now: Date
): Promise<Started> =>
  changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, details } = inside
    const { projectId, minutesId } = input

    assertOpenDraft(inside)
    await assertPlanIncludes(
      transaction,
      details.workspaceId,
      "aiMinutesSuggestions"
    )

    if (minutes.savedAt.getTime() !== expectedSavedAt.getTime()) {
      throw new StaleMinutesError()
    }

    const form = formOf(minutes.form)
    const stored = await withRows(transaction, minutes)
    const read = valuesOf(stored)
    const { members } = await minutesPeople(transaction, projectId)

    const material = materialOf({
      form,
      values: read,
      members: members.map(({ id, name, roles }) => ({
        id,
        name,
        role: rolesInFull(roles),
      })),
      names: await namesOf(transaction, namedIn(form, read)),
      linkNames: linkNamesOf(stored),
      transcript,
    })

    if (!material) {
      throw new EngineError("INVALID_INPUT", suggestionMessages.nothingWritten)
    }

    const requestId = await startRequest(transaction, {
      projectId,
      purpose: "minutes",
      minutesId,
      askedBy: actor,
      model,
      now,
    })

    return { requestId, material, read }
  })

// Checks again that the draft is there and still one, and stores what is left of the
// answer. It is compared with the rows and the suggestions there are at this moment.
const store = (
  ctx: ActionContext,
  input: OneMinutes,
  { requestId, material, read }: Started,
  { answer, tokens }: Awaited<ReturnType<typeof askFor>>,
  model: string
): Promise<number> =>
  changeFinal({ ctx, input }, async (inside) => {
    const { transaction, actor, minutes, project, phases } = inside

    assertOpenDraft(inside)

    // One that took too long was given up, and another may run by now.
    if (!(await endRequest(transaction, requestId, { tokens }))) {
      throw new AiError("timeout", tokens)
    }

    const checked = checkedSuggestions(answer, {
      ...material,
      read,
      now: valuesOf(await withRows(transaction, minutes)),
      targets: await linkTargets(transaction, project.id, phases),
      earlier: await suggestionsFor(transaction, minutes.id),
    })

    if (checked.length === 0) {
      return 0
    }

    const stored = await transaction
      .insert(aiSuggestions)
      .values(
        checked.map((each, place) => ({
          ...each,
          place,
          requestId,
          minutesId: minutes.id,
        }))
      )
      .returning()

    await writeAudit(
      transaction,
      { recordId: null, projectId: project.id, actor, action: "created" },
      [
        {
          field: `minutes.${minutes.id}.suggestions`,
          oldValue: null,
          newValue: {
            request: requestId,
            model,
            suggestions: stored.map(({ id, tableKey, rowId, cells }) => ({
              id,
              table: tableKey,
              row: rowId,
              cells,
            })),
          },
        },
      ]
    )

    return stored.length
  })

const askFor = (provider: AiProvider, { text }: Material) =>
  provider.ask({ instructions: INSTRUCTIONS, text, schema: suggestionSchema })

// Asks the AI to propose rows for a draft. Nothing in the minutes changes: each proposal
// waits until a student decides it. No transaction is open while the AI reads.
export async function suggestItems({
  ctx,
  input: { projectId, minutesId, expectedSavedAt, transcript },
  provider = currentAi(),
  now = new Date(),
}: {
  ctx: ActionContext
  input: AskInput
  provider?: AiProvider
  now?: Date
}): Promise<{ count: number }> {
  await asStudent(ctx, projectId)

  if (!provider) {
    throw new EngineError("INVALID_STATE", aiMessages.off)
  }

  if (transcript.length > LONGEST_TRANSCRIPT) {
    throw new TranscriptError()
  }

  const { model } = provider
  const input = { projectId, minutesId }

  const started = await start(
    ctx,
    { ...input, expectedSavedAt, transcript },
    model,
    now
  )

  try {
    const answered = await askFor(provider, started.material)

    return { count: await store(ctx, input, started, answered, model) }
  } catch (error) {
    const failed = error instanceof AiError ? error : undefined
    // Finalized, deleted or closed while the AI read: the person hears that.
    const refused = isEngineError(error) ? error : undefined
    const failureCode = failed?.code ?? refused?.code.toLowerCase() ?? "fault"

    await endRequest(ctx.database, started.requestId, {
      failureCode,
      tokens: failed?.tokens,
    })
    // Never the error itself: it may quote the minutes.
    console.error(
      `An AI request gave no suggestions: ${failureCode} (${started.requestId})`
    )

    throw refused ?? couldNotBeMade()
  }
}
