"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { ensureToolsRegistered } from "@/lib/tools"
import { requireSession } from "@/lib/session"
import {
  EmailRefusedError,
  SendNotReadyError,
  sendAcknowledgement,
} from "@/server/acknowledgement/acknowledgement"
import {
  RetryNotAllowedError,
  retryAcknowledgement,
} from "@/server/acknowledgement/delivery"
import {
  InviteNotReadyError,
  sendNegotiationInvite,
} from "@/server/contract/negotiation-invite"
import { sendSignatureRequest } from "@/server/contract/signature-contract"
import { sendTransmittal } from "@/server/contract/transmittal"
import { getDatabase } from "@/server/database"
import { sendTransmittedInvoice } from "@/server/payments/transmitted-invoice"
import { sendPaymentReceipt } from "@/server/payments/payment-receipt"
import { sendDeliveryTransmittal } from "@/server/review/delivery-transmittal"
import {
  requestFurtherRevisions,
  sendAcceptanceForm,
} from "@/server/review/acceptance-form"
import {
  PresentationNotReadyError,
  sendPresentationInvite,
} from "@/server/review/presentation-invite"
import {
  KickoffInviteNotReadyError,
  sendKickoffInvite,
} from "@/server/team/kickoff-invite"
import { resubmitClientRequest } from "@/server/intake/client-requests"
import {
  AgendaNotReadyError,
  InviteRefusedError,
  readyForMeeting,
  sendCalendarInvite,
} from "@/server/meetings/calendar-invite"
import {
  MeetingEmailRefusedError,
  MeetingNotReadyError,
  chooseMeetingTime,
  confirmMeeting,
  proposeMeetingTime,
  sendMeetingTimes,
} from "@/server/meetings/meeting-proposal"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import {
  InviteNotSentError,
  sendAlignmentInvite,
} from "@/server/scope/scope-of-work"
import { approveRecord } from "@imhogen/engine/records/approve-record"
import { checkSignature } from "@imhogen/engine/records/check-signature"
import { type ToolRecord } from "@imhogen/engine/records/record"
import {
  InvalidTransitionError,
  RecordNotEditableError,
  RecordNotFoundError,
  SelfApprovalError,
  SendBackReasonError,
  StaleRecordError,
} from "@imhogen/engine/records/record-errors"
import { saveDraft } from "@imhogen/engine/records/save-draft"
import { sendBackRecord } from "@imhogen/engine/records/send-back-record"
import { signField } from "@imhogen/engine/records/sign-field"
import { signRow } from "@imhogen/engine/records/sign-row"
import { submitRecord } from "@imhogen/engine/records/submit-record"
import { withdrawRecord } from "@imhogen/engine/records/withdraw-record"
import { ProjectNotActiveError } from "@imhogen/engine/projects/projects"
import { ToolNotAvailableError } from "@imhogen/engine/workflow/workflow"
import { ValidationError } from "@imhogen/engine/records/validate"
import { onSiteInput } from "@imhogen/engine/fields/on-site-signature"
import { raiseRecord } from "@imhogen/engine/records/many"
import type { FieldError } from "@imhogen/engine/records/validate"

const saveInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  cycle: z.number().int().min(1),
  values: z.record(z.string(), z.json()),
  // The `updatedAt` of the record the screen opened, as text, or left out when
  // the tool had no record yet.
  expectedUpdatedAt: z.string().optional(),
})

const recordInput = z.object({ recordId: z.uuid() })

const signInput = z.object({
  recordId: z.uuid(),
  fieldKey: z.string().min(1),
  // A signature given on site, such as D11.1's driver's: the name typed and
  // the drawing uploaded, for the record as it was when the pad opened.
  onSite: onSiteInput.extend({ updatedAt: z.iso.datetime() }).optional(),
})

const signRowInput = z.object({
  recordId: z.uuid(),
  field: z.string().min(1),
  row: z.number().int().min(0),
  column: z.string().min(1),
  // The record the screen shows: its submission, none before the first, so
  // a log submitted again since is refused rather than signed unseen; and
  // its save, so a draft's row is signed off only as the screen shows it.
  submittedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
  // A sign-off given on site, such as a D11.3 operator's: the name typed
  // and the drawing uploaded.
  onSite: onSiteInput.optional(),
})

const retryInput = z.object({ recordId: z.uuid(), sentTo: z.string() })

type SaveValues = {
  projectId: string
  toolId: string
  cycle: number
  values: z.infer<typeof saveInput>["values"]
  expectedUpdatedAt?: string
}

// `record` carries the saved record, so the screen keeps the time to save over.
// `invalid` is a refusal of what was typed, with a message for each field.
export type RecordResult =
  | { status: "done"; recordId: string; updatedAt: string }
  | {
      status: "invalid"
      errors: FieldError[]
      recordId?: string
      updatedAt?: string
    }
  | { status: "stale" }
  | { status: "error"; message: string }

function done(record: ToolRecord): RecordResult {
  return {
    status: "done",
    recordId: record.id,
    updatedAt: record.updatedAt.toISOString(),
  }
}

// The refusals the logic gives in its own words.
function refusal(error: Error): RecordResult | undefined {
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

async function attempt(
  run: (actor: string) => Promise<RecordResult>
): Promise<RecordResult> {
  const session = await requireSession()

  ensureToolsRegistered()

  try {
    const result = await run(session.user.id)

    // The overview shows each tool's state, and this page shows the record.
    revalidatePath("/projects/[projectId]", "page")
    revalidatePath("/projects/[projectId]/tools/[toolId]", "page")

    return result
  } catch (error) {
    const known = error instanceof Error ? refusal(error) : undefined

    if (known) {
      return known
    }

    throw error
  }
}

function checked(values: SaveValues) {
  const parsed = saveInput.safeParse(values)

  return parsed.success ? parsed.data : undefined
}

// Typed for callers, but checked again here: an action can be called by anyone.
export async function saveDraftAction(
  values: SaveValues
): Promise<RecordResult> {
  const input = checked(values)

  if (!input) {
    return { status: "error", message: "Check the form and try again." }
  }

  return attempt(async (actor) =>
    done(
      await saveDraft({
        ctx: { database: getDatabase(), actor },
        input: {
          projectId: input.projectId,
          toolId: input.toolId,
          cycle: input.cycle,
          values: input.values,
          expectedUpdatedAt: input.expectedUpdatedAt
            ? new Date(input.expectedUpdatedAt)
            : undefined,
        },
      })
    )
  )
}

// Saves the form, then sends the record for approval. When the form is not
// complete the draft stays saved and the problems go back for the fields.
export async function submitRecordAction(
  values: SaveValues
): Promise<RecordResult> {
  const input = checked(values)

  if (!input) {
    return { status: "error", message: "Check the form and try again." }
  }

  return attempt(async (actor) => {
    const saved = await saveDraft({
      ctx: { database: getDatabase(), actor },
      input: {
        projectId: input.projectId,
        toolId: input.toolId,
        cycle: input.cycle,
        values: input.values,
        expectedUpdatedAt: input.expectedUpdatedAt
          ? new Date(input.expectedUpdatedAt)
          : undefined,
      },
    })

    try {
      return done(
        await submitRecord({
          ctx: { database: getDatabase(), actor },
          input: { recordId: saved.id },
        })
      )
    } catch (error) {
      if (error instanceof ValidationError) {
        return {
          status: "invalid",
          errors: error.errors,
          recordId: saved.id,
          updatedAt: saved.updatedAt.toISOString(),
        }
      }

      throw error
    }
  })
}

export async function signFieldAction(values: {
  recordId: string
  fieldKey: string
  onSite?: { name: string; drawing: string; updatedAt: string }
}): Promise<RecordResult> {
  const parsed = signInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) =>
    done(
      await signField({
        ctx: { database: getDatabase(), actor },
        input: {
          recordId: input.recordId,
          fieldKey: input.fieldKey,
          given: input.onSite,
        },
      })
    )
  )
}

// Whether the signature may be given now, before the signing pad opens for
// one given on site, such as D11.1's driver's. Changes nothing.
export async function checkSignatureAction(values: {
  recordId: string
  fieldKey: string
}): Promise<RecordResult> {
  const parsed = signInput.omit({ onSite: true }).safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) =>
    done(
      await checkSignature({
        ctx: { database: getDatabase(), actor },
        input: { recordId: input.recordId, fieldKey: input.fieldKey },
      })
    )
  )
}

// A person signs their own row of a table each row of which its own person
// signs, such as a technician's row of D8.3, or a role signs a row off, such
// as the WS a D8.1 task, or has it signed on their screen, such as each
// operator of D11.3.
export async function signRowAction(values: {
  recordId: string
  field: string
  row: number
  column: string
  submittedAt: string | null
  updatedAt: string
  onSite?: { name: string; drawing: string }
}): Promise<RecordResult> {
  const parsed = signRowInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  const { recordId, submittedAt, updatedAt, onSite, ...cell } = parsed.data

  return attempt(async (actor) =>
    done(
      await signRow({
        ctx: { database: getDatabase(), actor },
        input: { recordId, cell, submittedAt, updatedAt, onSite },
      })
    )
  )
}

export async function approveRecordAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await approveRecord({
          ctx: { database: getDatabase(), actor },
          input: { recordId: input.recordId },
        })
      )
    } catch (error) {
      if (error instanceof ValidationError) {
        return {
          status: "error",
          message: `It cannot be approved yet: ${error.errors.map((each) => each.message).join(", ")}`,
        }
      }

      throw error
    }
  })
}

const sendBackInput = z.object({
  recordId: z.uuid(),
  reason: z.string().max(2000),
})

// The approver returns a submitted record to its writer, saying why.
export async function sendBackRecordAction(values: {
  recordId: string
  reason: string
}): Promise<RecordResult> {
  const parsed = sendBackInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the reason and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) =>
    done(
      await sendBackRecord({
        ctx: { database: getDatabase(), actor },
        input: { recordId: input.recordId, reason: input.reason },
      })
    )
  )
}

// The person who submitted a record takes it back to a draft before it is
// approved.
export async function withdrawRecordAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return attempt(async (actor) =>
    done(
      await withdrawRecord({
        ctx: { database: getDatabase(), actor },
        input: { recordId: parsed.data.recordId },
      })
    )
  )
}

// The PM's Send on D1.4. What stops it comes back in words for the button.
export async function sendAcknowledgementAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendAcknowledgement(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The CA's Send on D2.7: the draft contract to the client. What stops it
// comes back in words for the button.
export async function sendTransmittalAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(await sendTransmittal(getDatabase(), actor, input.recordId))
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The FO's Send on D3.6: the approved invoice to the client, which locks
// D3.6. What stops it comes back in words for the button.
export async function sendTransmittedInvoiceAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendTransmittedInvoice(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The FO's Send on D3.9: the payment receipt to the client, which locks
// D3.9. What stops it comes back in words for the button.
export async function sendPaymentReceiptAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendPaymentReceipt(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The PM's Send on D6.1: the Technical Data Package to the client, which
// locks D6.1. A field Submit would refuse comes back on the form; what
// else stops it comes back in words for the button.
export async function sendDeliveryTransmittalAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendDeliveryTransmittal(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The HE's Send to client on D6.10: the acceptance form, which then waits
// for the client's signature. What stops it comes back in words.
export async function sendAcceptanceFormAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendAcceptanceForm(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (error instanceof SendNotReadyError) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

const revisionsInput = z.object({
  recordId: z.uuid(),
  reason: z.string().max(4000),
})

// The client's Request further revisions on D6.10, with the reason, which
// locks it and starts the next review round.
export async function requestFurtherRevisionsAction(values: {
  recordId: string
  reason: string
}): Promise<{ status: "done" } | { status: "error"; message: string }> {
  const parsed = revisionsInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the reason and try again." }
  }

  const input = parsed.data

  const result = await attempt(async (actor) =>
    done(
      await requestFurtherRevisions(
        getDatabase(),
        actor,
        input.recordId,
        input.reason
      )
    )
  )

  if (result.status === "done") {
    return { status: "done" }
  }

  return {
    status: "error",
    message:
      result.status === "invalid"
        ? result.errors.map((error) => error.message).join(" ")
        : result.status === "error"
          ? result.message
          : "Reload the page and try again.",
  }
}

// The PM's Send invite on D6.2: the presentation's calendar invite to the
// client, which can go again after a change and never locks D6.2. What
// stops it comes back in words for the button.
export async function sendPresentationInviteAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendPresentationInvite(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof PresentationNotReadyError ||
        error instanceof InviteRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The CA's Send on D2.11: the final contract to the client for signature.
// What stops it comes back in words for the button.
export async function sendSignatureRequestAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendSignatureRequest(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof SendNotReadyError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The CA's Send calendar invite on D2.8: the negotiation meeting to the
// client. What stops it comes back in words for the button.
export async function sendNegotiationInviteAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await sendNegotiationInvite(getDatabase(), actor, input.recordId)
      )
    } catch (error) {
      if (
        error instanceof InviteNotReadyError ||
        error instanceof InviteRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The PM's Send invite on D4.6: the internal kick-off to D4.3's rostered
// engineers. What stops it comes back in words for the button.
export async function sendKickoffInviteAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(await sendKickoffInvite(getDatabase(), actor, input.recordId))
    } catch (error) {
      if (
        error instanceof KickoffInviteNotReadyError ||
        error instanceof InviteRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The PM's Retry on a D1.4 email that bounced or was never confirmed: the same
// email to the corrected address. What stops it comes back in words for the
// button.
export async function retryAcknowledgementAction(values: {
  recordId: string
  sentTo: string
}): Promise<RecordResult> {
  const parsed = retryInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the address and try again." }
  }

  const input = parsed.data

  return attempt(async (actor) => {
    try {
      return done(
        await retryAcknowledgement(
          getDatabase(),
          actor,
          input.recordId,
          input.sentTo
        )
      )
    } catch (error) {
      if (
        error instanceof RetryNotAllowedError ||
        error instanceof EmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

const resubmitInput = z.object({
  projectId: z.uuid(),
  answers: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
  files: z.array(z.string()),
})

// The client sends their web form again after a change request on D1.1 was
// approved. D1.1 locks at once.
export async function resubmitClientRequestAction(values: {
  projectId: string
  answers: Record<string, string | string[]>
  files: string[]
}): Promise<
  | { status: "done"; path: string }
  | { status: "invalid"; errors: { field: string; message: string }[] }
  | { status: "error"; message: string }
> {
  const parsed = resubmitInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Check the form and try again." }
  }

  const input = parsed.data

  const result = await attempt(async (actor) => {
    await resubmitClientRequest(
      getDatabase(),
      actor,
      input.projectId,
      input.answers,
      input.files
    )

    return { status: "done", recordId: input.projectId, updatedAt: "" }
  })

  if (result.status === "done") {
    return { status: "done", path: `/projects/${input.projectId}/tools/D1.1` }
  }

  if (result.status === "invalid") {
    return result
  }

  return {
    status: "error",
    message:
      result.status === "stale" ? "Reload and try again." : result.message,
  }
}

// What stops a D1.5 step comes back in words for the button.
function meetingStep(
  run: (actor: string) => Promise<ToolRecord>
): Promise<RecordResult> {
  return attempt(async (actor) => {
    try {
      return done(await run(actor))
    } catch (error) {
      if (
        error instanceof MeetingNotReadyError ||
        error instanceof MeetingEmailRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

const alignmentInput = z.object({ recordId: z.uuid() })

// The Lead Engineer's Send calendar invite on D1.13.
export async function sendAlignmentInviteAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = alignmentInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return attempt(async (actor) => {
    try {
      return done(
        await sendAlignmentInvite(getDatabase(), actor, parsed.data.recordId)
      )
    } catch (error) {
      if (
        error instanceof MeetingNotReadyError ||
        error instanceof InviteNotSentError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The OM's Send to client on D1.5.
export async function sendMeetingTimesAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return meetingStep((actor) =>
    sendMeetingTimes(getDatabase(), actor, parsed.data.recordId)
  )
}

// The OM's Confirm meeting on D1.5, which locks it.
export async function confirmMeetingAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return meetingStep((actor) =>
    confirmMeeting(getDatabase(), actor, parsed.data.recordId)
  )
}

const chooseInput = z.object({
  recordId: z.uuid(),
  slot: z.number().int().min(1),
  comment: z.string().optional(),
})

// The client's choice of a meeting time on D1.5.
export async function chooseMeetingTimeAction(values: {
  recordId: string
  slot: number
  comment?: string
}): Promise<RecordResult> {
  const parsed = chooseInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Choose one of the times." }
  }

  const { recordId, ...choice } = parsed.data

  return meetingStep((actor) =>
    chooseMeetingTime(getDatabase(), actor, recordId, choice)
  )
}

const proposeInput = z.object({
  recordId: z.uuid(),
  date: z.string(),
  time: z.string(),
  timeZone: z.string(),
  comment: z.string().optional(),
})

// The client's own time on D1.5, when none of the times suit.
export async function proposeMeetingTimeAction(values: {
  recordId: string
  date: string
  time: string
  timeZone: string
  comment?: string
}): Promise<RecordResult> {
  const parsed = proposeInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Give a date and a time." }
  }

  const { recordId, ...proposed } = parsed.data

  return meetingStep((actor) =>
    proposeMeetingTime(getDatabase(), actor, recordId, proposed)
  )
}

// What stops a D1.6 step comes back in words for the button.
function agendaStep(
  run: (actor: string) => Promise<ToolRecord>
): Promise<RecordResult> {
  return attempt(async (actor) => {
    try {
      return done(await run(actor))
    } catch (error) {
      if (
        error instanceof AgendaNotReadyError ||
        error instanceof InviteRefusedError
      ) {
        return { status: "error", message: error.message }
      }

      throw error
    }
  })
}

// The OM's Send calendar invite on D1.6.
export async function sendCalendarInviteAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return agendaStep((actor) =>
    sendCalendarInvite(getDatabase(), actor, parsed.data.recordId)
  )
}

// The OM's Ready for the meeting on D1.6, which locks it.
export async function readyForMeetingAction(values: {
  recordId: string
}): Promise<RecordResult> {
  const parsed = recordInput.safeParse(values)

  if (!parsed.success) {
    return { status: "error", message: "Reload and try again." }
  }

  return agendaStep((actor) =>
    readyForMeeting(getDatabase(), actor, parsed.data.recordId)
  )
}

const raiseInput = z.object({
  projectId: z.uuid(),
  toolId: z.string().min(1),
  raisedFor: z.string().min(1),
})

export type RaiseResult =
  { status: "raised"; cycle: number } | { status: "error"; message: string }

// Raises a new record of a tool of many records, such as an RFQ for one
// D7.2 category, and gives the cycle the screen opens it at.
export async function raiseRecordAction(values: {
  projectId: string
  toolId: string
  raisedFor: string
}): Promise<RaiseResult> {
  const input = raiseInput.safeParse(values)

  if (!input.success) {
    return { status: "error", message: "Choose what to raise it for." }
  }

  const session = await requireSession()

  ensureToolsRegistered()

  try {
    const cycle = await raiseRecord(
      getDatabase(),
      session.user.id,
      input.data.projectId,
      input.data.toolId,
      input.data.raisedFor,
      session.user.name
    )

    revalidatePath("/projects/[projectId]", "page")
    revalidatePath("/projects/[projectId]/tools/[toolId]", "page")

    return { status: "raised", cycle }
  } catch (error) {
    const known = error instanceof Error ? refusal(error) : undefined

    if (known?.status === "invalid") {
      return {
        status: "error",
        message: known.errors.map((each) => each.message).join(" "),
      }
    }

    if (known?.status === "error") {
      return known
    }

    throw error
  }
}
