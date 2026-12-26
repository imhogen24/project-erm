import type { Transaction } from "../audit/audit"
import {
  notifyRowSignaturesNeeded,
  notifySignatureNeeded,
  type PendingEmail,
} from "../notifications/raise"
import { tools } from "../tools/registry"
import { fieldsOff } from "./only-when"
import { nextTurn, rowSignatureLabel, unsignedRows } from "./signatures"
import type { ToolRecord } from "./record"

// Tells whoever signs each `askedOnStart` signature the project asks for,
// once its record is started, such as the FO on a negotiated D2.10.
export async function askOnStart(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const off = await fieldsOff(
    transaction,
    record.projectId,
    record.toolId,
    record.payload
  )

  const emails: PendingEmail[] = []

  for (const field of tools.getTool(record.toolId)?.fields ?? []) {
    if (
      field.type !== "signature" ||
      !field.askedOnStart ||
      off.has(field.key)
    ) {
      continue
    }

    emails.push(
      ...(await notifySignatureNeeded(transaction, actor, record, {
        label: field.label,
        signedBy: field.signedBy ?? [],
      }))
    )
  }

  return emails
}

// Asks each person the record's rows pick to sign their row, such as each
// technician on a submitted D8.3, in the app, and returns the emails to send
// once the transaction commits. A row already signed asks nobody.
export async function askRowSigners(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  return notifyRowSignaturesNeeded(
    transaction,
    actor,
    record,
    unsignedRows(record.toolId, record.payload).map((row) => ({
      signer: row.signer,
      label: rowSignatureLabel(record.toolId, row, record.payload),
    }))
  )
}

// Asks whoever signs next on a record signed in turn, in the app, and returns
// the emails to send once the transaction commits.
export async function askNextSignature(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const next = nextTurn(record.toolId, record.payload)

  return next
    ? notifySignatureNeeded(transaction, actor, record, {
        label: next.label,
        signedBy: next.signedBy ?? [],
      })
    : []
}
