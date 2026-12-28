import { isDeepStrictEqual } from "node:util"
import { eq } from "drizzle-orm"

import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, writeAudit, type Transaction } from "../audit/audit"
import { withoutInherited } from "./inherited"
import { keepReadOnly } from "./read-only"
import { keepReviewed } from "./review"
import { tellPicked } from "./picked"
import { heldDecision } from "./decision"
import { heldIssued } from "./issued"
import { heldRaised } from "./raised"
import {
  withGivenIds,
  withoutLastNumbers,
  withoutUnusedCells,
} from "./kept-ids"
import { withNeededCells } from "./unneeded-rows"
import { withoutGoneAnswers } from "./item-grids"
import { datedKeys, datedOnSave } from "./dated-on-save"
import {
  rowSignaturesOf,
  signatureField,
  signaturesOf,
  turnsOf,
  withFrozenRows,
  withKeptSignOffs,
  withRowSignatures,
  withoutSignatures,
} from "./signatures"
import { type ToolRecord, columns, nextUpdatedAt } from "./record"
import { RecordNotEditableError } from "./record-errors"

// Saves checked values over a draft the caller has locked. A signature vouches
// for the values it was given on, so editing any other field clears every
// signature, with its own audit lines, but a sign-off a role gave on a row,
// such as D8.1's finished task, vouches for its row alone, so it stays
// while that row is unchanged (withKeptSignOffs). Saving the same values
// changes nothing.
export async function writeDraft(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  values: JsonObject
): Promise<ToolRecord> {
  if (current.state !== "draft") {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be edited`
    )
  }

  const before = withoutSignatures(current.toolId, current.payload)
  const signatures = signaturesOf(current.toolId, current.payload)
  const rowSignatures = rowSignaturesOf(current.toolId, current.payload)

  const kept = {
    ...keepReviewed(
      current.toolId,
      current.payload,
      keepReadOnly(
        current.toolId,
        current.payload,
        await withoutGoneAnswers(
          transaction,
          current.projectId,
          current.toolId,
          values
        )
      )
    ),
    ...heldDecision(current.toolId, current.payload),
    ...heldIssued(current.toolId, current.payload),
    ...heldRaised(current.toolId, current.payload),
  }

  for (const key of datedKeys(current.toolId)) {
    delete kept[key]
  }

  // A row signed off in a column that freezes it stays as signed, so the
  // edit check and the audit see only what is stored.
  const next = withGivenIds(
    current.toolId,
    current.payload,
    await withNeededCells(
      transaction,
      current,
      withoutUnusedCells(
        current.toolId,
        withFrozenRows(current.toolId, current.payload, {
          ...kept,
          ...datedOnSave(current.toolId, current.payload, kept),
        })
      )
    )
  )

  const edited = !isDeepStrictEqual(
    withoutInherited(current.toolId, before),
    next
  )

  // A tool signed from a field is signed for what it sent, which an edit can
  // no longer change (freezesOnceSet), so its signatures stay.
  const turns = turnsOf(current.toolId)
  const keeps = turns !== undefined && "from" in turns

  // A signature given on site, such as D11.1's driver's, is for the record
  // as it stood, so any edit clears it, even where the others stay.
  const standing = edited
    ? Object.fromEntries(
        Object.entries(signatures).filter(
          ([key]) => !signatureField(current.toolId, key)?.onSite
        )
      )
    : signatures

  const payload =
    edited && !keeps
      ? withKeptSignOffs(current.toolId, current.payload, next)
      : withRowSignatures({ ...next, ...standing }, rowSignatures)

  if (isDeepStrictEqual(payload, current.payload)) {
    return current
  }

  const [updated] = await transaction
    .update(toolRecords)
    .set({ payload, updatedAt: nextUpdatedAt(current) })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  const entry = {
    recordId: current.id,
    projectId: current.projectId,
    actor,
    action: "updated" as const,
  }

  await writeAudit(
    transaction,
    entry,
    payloadChanges(
      withoutLastNumbers(current.toolId, before),
      withoutLastNumbers(current.toolId, next)
    )
  )

  await tellPicked(transaction, actor, current, current.payload, payload)

  const held = { ...signatures, ...rowSignatures }

  const remaining = {
    ...signaturesOf(current.toolId, payload),
    ...rowSignaturesOf(current.toolId, payload),
  }

  if (edited && !isDeepStrictEqual(held, remaining)) {
    await writeAudit(
      transaction,
      { ...entry, reason: "Signatures cleared: the record was edited" },
      payloadChanges(held, remaining)
    )
  }

  return updated!
}
