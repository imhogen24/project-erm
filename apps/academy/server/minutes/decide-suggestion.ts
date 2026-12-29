import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { EngineError } from "@imhogen/engine/errors"

import type { AiSuggestion, MeetingMinutes } from "@/db/schema"
import { formOf } from "@/lib/minutes/forms"
import { withoutSignOffs } from "@/lib/minutes/sign-off"
import { suggestionMessages, whyNotAccept } from "@/lib/minutes/suggestions"
import {
  decide,
  holdPending,
  suggestionsFor,
  type Decision,
} from "@/server/ai/suggestions"

import { changeMinutes, doerOf, minutesOf, type InMinutes } from "./access"
import type { OneMinutes } from "./change-final"
import { linkTargets } from "./link-targets"
import { StaleMinutesError } from "./minutes-errors"
import { minutesPeople } from "./minutes-people"
import { valuesOf, withRows } from "./minutes-values"
import { saveInside } from "./save-minutes"
import { asStudent, assertStudent } from "./student-only"
import { givenCells, withSuggestion } from "./suggestion-rows"

export type OneSuggestion = OneMinutes & { suggestionId: string }

// Marks a suggestion that is held, with its line in the audit log.
async function mark(
  {
    transaction,
    actor,
    project,
  }: Pick<InMinutes, "transaction" | "actor" | "project">,
  { id, minutesId }: Pick<AiSuggestion, "id" | "minutesId">,
  decision: Decision,
  now: Date
) {
  await decide(transaction, { id, by: actor, now }, decision)
  await writeAudit(
    transaction,
    {
      recordId: null,
      projectId: project.id,
      actor,
      action: "updated",
      at: now,
    },
    [
      {
        field: `minutes.${minutesId}.suggestions.${id}`,
        oldValue: "pending",
        newValue:
          decision.state === "accepted"
            ? { state: decision.state, row: decision.row }
            : decision.state,
      },
    ]
  )
}

type InSuggestion = InMinutes & {
  minutes: MeetingMinutes
  suggestion: AiSuggestion
}

// The gate for both decisions: a student, a draft that can still be written, and a
// suggestion nobody decided. The minutes are held first, as a save holds them.
async function changeSuggestion(
  {
    ctx,
    input: { projectId, minutesId, suggestionId },
  }: { ctx: ActionContext; input: OneSuggestion },
  change: (inside: InSuggestion) => Promise<void>
): Promise<void> {
  await asStudent(ctx, projectId)
  await changeMinutes({ ctx, projectId }, async (inside) => {
    const { transaction, actor } = inside

    assertStudent(doerOf(inside, actor))

    const minutes = await minutesOf(transaction, inside, minutesId, {
      hold: true,
    })

    if (minutes.state !== "draft") {
      throw new EngineError("INVALID_STATE", suggestionMessages.final)
    }

    const suggestion = await holdPending(transaction, {
      id: suggestionId,
      minutesId: minutes.id,
    })

    await change({ ...inside, minutes, suggestion })
  })
}

// The minutes as a student's own form would send them: without the numbers the app counts
// and the supervisor's sign-offs.
function asSent(minutes: MeetingMinutes, values: JsonObject): JsonObject {
  const { definition } = formOf(minutes.form)

  const ofApp = new Set(
    definition.fields.flatMap(({ key, systemFilled }) =>
      systemFilled ? [key] : []
    )
  )

  return withoutSignOffs(
    Object.fromEntries(
      Object.entries(values).filter(([key]) => !ofApp.has(key))
    )
  )
}

// Puts what the AI proposed into the draft, in the student's name, through the same code
// as a typed save. What it proposed comes from the app's own table, never from the caller.
export async function acceptSuggestion({
  ctx,
  input: { expectedSavedAt, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneSuggestion & { expectedSavedAt: Date }
  now?: Date
}): Promise<void> {
  await changeSuggestion({ ctx, input }, async (inside) => {
    const { transaction, project, phases, minutes, suggestion } = inside
    const { tableKey: table, rowId, held } = suggestion

    if (minutes.savedAt.getTime() !== expectedSavedAt.getTime()) {
      throw new StaleMinutesError()
    }

    const values = valuesOf(await withRows(transaction, minutes))
    const { members } = await minutesPeople(transaction, project.id)

    const given = givenCells(suggestion, {
      members,
      targets:
        suggestion.cells.link === undefined
          ? []
          : await linkTargets(transaction, project.id, phases),
    })

    const why = whyNotAccept(
      {
        table,
        rowId,
        held,
        namesGone: rowId !== null && Object.keys(given).length === 0,
      },
      values
    )

    if (why) {
      throw new EngineError("INVALID_STATE", why)
    }

    const { givenIds } = await saveInside(
      inside,
      {
        minutesId: minutes.id,
        values: withSuggestion(asSent(minutes, values), suggestion, given),
        expectedSavedAt,
      },
      now
    )

    await mark(
      inside,
      suggestion,
      // A new row is the last of its table.
      { state: "accepted", row: rowId ?? givenIds[table]!.at(-1)! },
      now
    )
  })
}

// Takes it off the list. Nothing in the minutes changes.
export const rejectSuggestion = ({
  ctx,
  input,
  now = new Date(),
}: {
  ctx: ActionContext
  input: OneSuggestion
  now?: Date
}): Promise<void> =>
  changeSuggestion({ ctx, input }, (inside) =>
    mark(inside, inside.suggestion, { state: "rejected" }, now)
  )

// What nobody decided lapses as the minutes become final, in the same transaction. The
// caller holds the minutes, so none is decided meanwhile.
export async function lapseSuggestions(
  inside: InMinutes,
  minutesId: string,
  now: Date
): Promise<void> {
  const all = await suggestionsFor(inside.transaction, minutesId)

  for (const suggestion of all.filter(({ state }) => state === "pending")) {
    await mark(inside, suggestion, { state: "lapsed" }, now)
  }
}
