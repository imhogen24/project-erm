import { and, eq } from "drizzle-orm"

import type { Database } from "../db"
import { files } from "../db/schema"
import type { Transaction } from "../audit/audit"
import { PermissionDeniedError, rolesOn } from "../permissions/permissions"
import { clearSignatureNeeded, type PendingEmail } from "../notifications/raise"
import { unmetSubmitRules } from "./filled-on-lock"
import { fieldsOff } from "./only-when"
import { unmetReview } from "./review"
import {
  approvingTurn,
  reviewingTurn,
  nextTurn,
  signatureField,
  turnsOf,
  turnsOpen,
} from "./signatures"
import { ValidationError } from "./validate"
import { fileIdOf } from "../fields/file-reference"
import { onSiteInput, type OnSiteInput } from "../fields/on-site-signature"
import { recordHooks } from "./hooks"
import { askNextSignature } from "./ask-signatures"
import { unsafeLockDraftIn } from "./lock-draft"
import { move } from "./move-record"
import {
  type ToolRecord,
  readOnlyNow,
  assertMay,
  unsafeLoadRecord,
} from "./record"
import {
  InvalidTransitionError,
  RecordNotEditableError,
  SelfApprovalError,
} from "./record-errors"
import { assertSubmittable } from "./submit-checks"

// A signature signed in turn is signed once the record is submitted, or, for
// a tool signed from a field, once the system fills it, only when every one
// before it is signed. The approving one is never signed by whoever
// submitted the record, as with Approve.
function assertTurn(current: ToolRecord, fieldKey: string, actor: string) {
  const turns = turnsOf(current.toolId)!
  const next = nextTurn(current.toolId, current.payload)
  const field = signatureField(current.toolId, fieldKey)!

  const onDraft = "from" in turns

  if (current.state === "draft" && !onDraft) {
    throw new RecordNotEditableError(
      `${field.label} is signed once the record is submitted`
    )
  }

  if (
    current.state === "draft" &&
    !turnsOpen(current.toolId, "draft", current.payload)
  ) {
    throw new RecordNotEditableError(`${field.label} is signed once it is sent`)
  }

  const signable = onDraft ? ["draft"] : ["submitted", "approved"]

  if (!signable.includes(current.state)) {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be signed`
    )
  }

  if (next?.key !== fieldKey) {
    throw new InvalidTransitionError(
      next
        ? `${field.label} is signed after ${next.label}`
        : `${field.label} is already signed`
    )
  }

  if (
    fieldKey === approvingTurn(current.toolId) &&
    current.submittedBy === actor
  ) {
    throw new SelfApprovalError(
      "The person who submitted this record cannot approve it"
    )
  }
}

// After a signature signed in turn: the approving one approves the record,
// the last one locks it, and otherwise whoever signs next is asked. The last
// signature of a tool signed from a field locks its draft straight away:
// nobody approves it.
export async function afterTurn(
  transaction: Transaction,
  actor: string,
  record: ToolRecord,
  fieldKey: string,
  outbox: PendingEmail[]
): Promise<ToolRecord> {
  await clearSignatureNeeded(transaction, record.id)

  const approved =
    fieldKey === approvingTurn(record.toolId)
      ? await move(transaction, actor, record, "approved", outbox)
      : record

  if (nextTurn(approved.toolId, approved.payload)) {
    outbox.push(...(await askNextSignature(transaction, actor, approved)))

    return approved
  }

  if (approved.state === "draft") {
    return unsafeLockDraftIn({
      ctx: { transaction, actor, outbox },
      input: { recordId: approved.id, systemValues: {} },
    })
  }

  return move(transaction, actor, approved, "locked", outbox)
}

// Who may sign a signature field now, before anything is read under lock:
// only a person holding one of the roles the field names, whatever access
// they have to the rest of the record, on a project at work that asks for
// the field. The approving signature needs the right to approve.
export async function signerChecks(
  database: Database,
  actor: string,
  recordId: string,
  fieldKey: string
) {
  const record = await unsafeLoadRecord(database, recordId)
  const field = signatureField(record.toolId, fieldKey)

  if (!field) {
    throw new ValidationError([
      { field: fieldKey, message: "Not a signature field of this tool" },
    ])
  }

  const signers = field.signedBy ?? []
  const held = await rolesOn(database, actor, record.projectId)

  if (!signers.some((role) => held.includes(role))) {
    throw new PermissionDeniedError(
      `Only ${signers.join(", ")} may sign ${field.label}`
    )
  }

  if (await readOnlyNow(database, record.projectId, record.toolId)) {
    throw new PermissionDeniedError(
      `${record.toolId} cannot be signed on this project for now`
    )
  }

  if (
    (
      await fieldsOff(database, record.projectId, record.toolId, record.payload)
    ).has(fieldKey)
  ) {
    throw new ValidationError([
      { field: fieldKey, message: "This project does not ask for it" },
    ])
  }

  const turns = turnsOf(record.toolId)
  const inTurn = turns?.order.includes(fieldKey) ?? false

  // The approving signature is an approval, so it needs the right to approve.
  if (approvingTurn(record.toolId) === fieldKey) {
    await assertMay(database, actor, record.projectId, record.toolId, "approve")
  }

  return { record, field, turns, inTurn }
}

// Whether the record, read under lock, may take the signature now: its turn,
// a complete record where the turns are `checked`, and the answers the
// signature waits for.
export async function assertSignableNow(
  transaction: Transaction,
  current: ToolRecord,
  {
    field,
    fieldKey,
    actor,
    turns,
    inTurn,
  }: Awaited<ReturnType<typeof signerChecks>> & {
    fieldKey: string
    actor: string
  }
) {
  if (inTurn) {
    assertTurn(current, fieldKey, actor)

    // A draft signed in turn with `checked` must be what a submit would
    // take, such as D7.3's RFQ with its vendor, dates and an item.
    if (turns && "from" in turns && turns.checked) {
      await assertSubmittable(transaction, current)
    }

    // The approver's own answers must be given before they approve.
    const unanswered =
      fieldKey === reviewingTurn(current.toolId)
        ? unmetReview(current.toolId, current.payload)
        : []

    if (unanswered.length > 0) {
      throw new ValidationError(unanswered)
    }

    // What the project's other records still hold back, such as the ERM's
    // D8.6 until every traveler is approved.
    const open =
      (await recordHooks().signProblems?.(transaction, current)) ?? []

    if (open.length > 0) {
      throw new ValidationError(open)
    }
  } else if (current.state !== "draft" && current.state !== "submitted") {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be signed`
    )
  }

  // The answers the signature waits for, such as D6.10's vault question
  // answered Yes before the HE countersigns.
  // A table's column needs the option on every row, such as D9.1's checks
  // all Pass, naming the rows short of it.
  const unmet = field.signWhen
    ? unmetSubmitRules(
        current.toolId,
        current.payload,
        new Map(),
        field.signWhen
      )
    : []

  if (unmet.length > 0) {
    throw new ValidationError(unmet)
  }
}

// The drawing of a signature given on site must be a picture the person
// holding the screen uploaded to the project.
export async function assertOwnDrawing(
  database: Database,
  actor: string,
  projectId: string,
  drawing: string
) {
  const id = fileIdOf(drawing)

  const [file] = id
    ? await database
        .select({ contentType: files.contentType })
        .from(files)
        .where(
          and(
            eq(files.id, id),
            eq(files.projectId, projectId),
            eq(files.uploadedBy, actor)
          )
        )
    : []

  if (!file?.contentType.startsWith("image/")) {
    throw new ValidationError([
      { field: "drawing", message: "Draw the signature again" },
    ])
  }
}

// What the pad sent for a signature given on site, such as D11.1's driver's
// or a D11.3 operator's: the name trimmed, and never blank, whoever calls.
// Refused for a signature given in the app, and needed for one on site.
export function onSiteGiven(
  given: OnSiteInput | undefined,
  onSite: boolean,
  at: { field: string; row?: number; column?: string }
): OnSiteInput | undefined {
  const parsed = given
    ? onSiteInput.safeParse({ name: given.name, drawing: given.drawing }).data
    : undefined

  if (given && !parsed) {
    throw new ValidationError([{ ...at, message: "Type the signer's name" }])
  }

  if (onSite && !parsed) {
    throw new ValidationError([
      { ...at, message: "Draw the signature and type the signer's name" },
    ])
  }

  if (!onSite && parsed) {
    throw new ValidationError([
      { ...at, message: "Signed by the person signed in" },
    ])
  }

  return parsed
}
