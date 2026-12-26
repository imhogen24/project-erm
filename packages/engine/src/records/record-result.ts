import { PermissionDeniedError } from "../permissions/permissions"
import { ProjectNotActiveError } from "../projects/projects"
import { ToolNotAvailableError } from "../workflow/workflow"
import { givenIdsOf } from "./kept-ids"
import type { ToolRecord } from "./record"
import {
  InvalidTransitionError,
  RecordNotEditableError,
  RecordNotFoundError,
  SelfApprovalError,
  SendBackReasonError,
  StaleRecordError,
} from "./record-errors"
import { ValidationError, type FieldError } from "./validate"

// What an app's record actions answer the record screens with. `done` carries
// the saved record, so the screen keeps the time to save over. `invalid` is a
// refusal of what was typed, with a message for each field.
export type RecordResult =
  | {
      status: "done"
      recordId: string
      updatedAt: string
      // The IDs of the rows as saved, by table, of a tool that keeps them.
      givenIds?: Record<string, string[]>
    }
  | {
      status: "invalid"
      errors: FieldError[]
      recordId?: string
      updatedAt?: string
    }
  | { status: "stale" }
  | { status: "error"; message: string }

export function done(record: ToolRecord): RecordResult {
  const givenIds = givenIdsOf(record.toolId, record.payload)

  return {
    status: "done",
    recordId: record.id,
    updatedAt: record.updatedAt.toISOString(),
    ...(givenIds && { givenIds }),
  }
}

// The refusals the logic gives in its own words.
export function refusal(error: Error): RecordResult | undefined {
  if (error instanceof StaleRecordError) {
    return { status: "stale" }
  }

  if (error instanceof ValidationError) {
    return { status: "invalid", errors: error.errors }
  }

  if (
    error instanceof PermissionDeniedError ||
    error instanceof RecordNotEditableError ||
    error instanceof RecordNotFoundError ||
    error instanceof InvalidTransitionError ||
    error instanceof SelfApprovalError ||
    error instanceof SendBackReasonError ||
    error instanceof ToolNotAvailableError ||
    error instanceof ProjectNotActiveError
  ) {
    return { status: "error", message: error.message }
  }

  return undefined
}
