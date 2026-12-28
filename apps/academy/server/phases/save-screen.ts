import type { ActionContext } from "@imhogen/engine/context"
import type { ToolRecord } from "@imhogen/engine/records/record"
import { RecordNotEditableError } from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"

import { isChapter } from "@/lib/thesis"
import { DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"
import {
  dataBefore,
  holdPlan,
  planBefore,
  refuseGoneRows,
  refuseRemovedRows,
} from "@/server/test-plan/planned-rows"
import { planEdited } from "@/server/test-plan/take-back"
import { chapterEdited } from "@/server/thesis/chapter-edited"

import { beforeSave, refuseLocked } from "./column-locks"
import { writeRefusal } from "./write-refusal"

type Input = Omit<Parameters<typeof saveDraft>[0]["input"], "cycle">

// Saves what a student typed on a screen, and starts its record the first time.
// The phase is held until the record is saved, so nothing is saved in a phase
// that is being submitted, or taken away, at that moment. A screen has one
// record, so it is always the first cycle's.
export async function saveScreen({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: Input
}): Promise<ToolRecord> {
  return database.transaction(async (transaction) => {
    const refused = await writeRefusal(transaction, actor, input, {
      hold: true,
    })

    if (refused !== undefined) {
      throw new RecordNotEditableError(refused)
    }

    await holdPlan(transaction, input)

    const before = await beforeSave(transaction, input)
    const plan = await planBefore(transaction, input)
    const data = await dataBefore(transaction, input)

    const saved = await saveDraft({
      ctx: { database: transaction, actor },
      input: { ...input, cycle: 1 },
    })

    await refuseLocked(transaction, input, before, saved.payload)

    if (isChapter(input.toolId)) {
      await chapterEdited(transaction, input)
    }

    if (input.toolId === RAW_TEST_DATA) {
      await refuseGoneRows(transaction, input, data, {
        sent: input.values,
        saved: saved.payload,
      })
    }

    if (input.toolId === DOE_PLAN) {
      await refuseRemovedRows(transaction, input, plan, saved.payload)
      await planEdited({ transaction, actor }, input.projectId, saved.payload)
    }

    return saved
  })
}
