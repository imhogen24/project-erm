import type { ToolRecord } from "./record"

export class InvalidTransitionError extends Error {}

export class RecordNotEditableError extends Error {}

export class RecordNotFoundError extends Error {}

export class SelfApprovalError extends Error {}

// Carries the newer record, so the screen can show what changed.
export class StaleRecordError extends Error {
  readonly record: ToolRecord

  constructor(record: ToolRecord) {
    super("Someone else saved this record after you opened it")
    this.record = record
  }
}

export class SendBackReasonError extends Error {}
