import { notFound, redirect } from "next/navigation"
import type { ReactNode } from "react"
import { z } from "zod"

import { recordStates, type RecordState } from "@/db/schema"

import { AppSidebar } from "@/components/app-sidebar"
import { CalendarAgendaScreen } from "@/components/calendar-agenda-screen"
import { ClientRequestPanel } from "@/components/client-request-panel"
import { DeliveryChip } from "@/components/delivery-chip"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { MeetingChoice } from "@/components/meeting-choice"
import { MeetingProposalScreen } from "@/components/meeting-proposal-screen"
import { MobileBar } from "@/components/mobile-bar"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { RaiseRecord } from "@imhogen/ui/components/raise-record"
import { RecordList } from "@/components/record-list"
import { recordListOf } from "@imhogen/engine/records/many"
import { PdfPreviews } from "@imhogen/ui/components/pdf-preview-field"
import { ErmRecordApp } from "@/components/record-app"
import { RecordComments } from "@imhogen/ui/components/record-comments"
import { RecordForm } from "@imhogen/ui/components/record-form"
import { RequestChange } from "@imhogen/ui/components/request-change"
import { SheetActions } from "@imhogen/ui/components/sheet-actions"
import { WithdrawRecord } from "@imhogen/ui/components/withdraw-record"
import { ClientEmailView } from "@/components/client-email"
import { ClientRequestForm } from "@/components/client-request-form"
import {
  ClientRequestTables,
  type ChangedFile,
} from "@/components/client-request-tables"
import { RetryEmail } from "@/components/retry-email"
import { ToolNoAccess } from "@/components/tool-no-access"
import { ToolSheet } from "@/components/tool-sheet"
import { TriageScreen } from "@/components/triage-screen"
import { clientFilesPayload } from "@/lib/client-files"
import { renamedTool } from "@/lib/renamed-tools"
import { plural } from "@/lib/plural"
import { triagePayload } from "@/lib/triage"
import { isItAdmin } from "@/lib/roles"
import { requireSession } from "@/lib/session"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { registeredTools } from "@/lib/tools"
import {
  ACKNOWLEDGEMENT,
  acknowledgementDraft,
  missingToSend,
  sendableOf,
} from "@/server/acknowledgement/acknowledgement"
import { acknowledgementDelivery } from "@/server/acknowledgement/delivery"
import { getDatabase } from "@/server/database"
import { isCyclePaid } from "@/server/payments/reconciled-submit"
import {
  clientAnswersOf,
  clientChangesOf,
  type ClientChanges,
} from "@/server/intake/client-requests"
import { getClientRequestPreview } from "@/server/intake/preview"
import { agendaOf } from "@/lib/calendar-agenda"
import { notesStart } from "@/lib/meeting-notes"
import {
  CALENDAR_AGENDA,
  clientAttendees,
  meetingDetails,
  projectTeam,
} from "@/server/meetings/calendar-invite"
import {
  MEETING_PROPOSAL,
  proposalOf,
  schedulingContext,
} from "@/server/meetings/meeting-proposal"
import { getRequestDetails } from "@/server/intake/request-details"
import { MEETING_NOTES, lockedCalendar } from "@/server/meetings/meeting-notes"
import type { DocumentControl } from "@/server/document-control/document-control"
import {
  PermissionDeniedError,
  can,
  rolesOn,
} from "@imhogen/engine/permissions"
import { getApp } from "@imhogen/engine/app-definition"
import { getProjectOverview } from "@imhogen/engine/projects/projects"
import {
  NEEDS_ASSESSMENT,
  clientTechnicalAnswers,
} from "@/server/needs/needs-assessment"
import { hiddenFromClient } from "@imhogen/engine/records/record"
import {
  recordClientOpened,
  recordViewed,
} from "@imhogen/engine/records/record-opened"
import { sentBackReason } from "@imhogen/engine/records/sent-back-reason"
import { SCOPE_OF_WORK, clientMeeting } from "@/server/scope/scope-of-work"
import { AlignmentMeetingActions } from "@/components/alignment-meeting-actions"
import { roleList } from "@/lib/role-titles"
import { writingRoles } from "@imhogen/engine/permissions"
import {
  missingToConfirm,
  missingToSendTimes,
  proposalOf as meetingOf,
} from "@/lib/meeting-proposal"
import { FEASIBILITY, feasibilityStart } from "@/server/feasibility/feasibility"
import { COST_ESTIMATION } from "@/lib/cost-estimation"
import { costStart } from "@/server/cost/cost-estimation"
import { PROJECT_BRIEF, T3_QUOTE } from "@/lib/project-brief"
import { HANDOFF } from "@/lib/handoff"
import { handoffStart } from "@/server/handoff/handoff"
import { briefStart, quoteStart } from "@/server/brief/project-brief"
import { STANDARD_CONTRACT } from "@/lib/standard-contract"
import { contractStart } from "@/server/contract/standard-contract"
import { INITIAL_DRAFT } from "@/lib/initial-draft"
import { draftStart } from "@/server/contract/initial-draft"
import { PM_REVIEW } from "@/lib/pm-review"
import { pmReviewStart } from "@/server/contract/pm-review"
import { FINANCE_REVIEW } from "@/lib/finance-review"
import { financeReviewStart } from "@/server/contract/finance-review"
import { EXECUTIVE_REVIEW } from "@/lib/executive-review"
import { executiveReviewStart } from "@/server/contract/executive-review"
import { BASELINE } from "@/lib/baseline"
import { baselineStart } from "@/server/contract/baseline"
import { TRANSMITTAL } from "@/lib/transmittal"
import {
  missingToSend as transmittalMissing,
  transmittalStart,
} from "@/server/contract/transmittal"
import { NEGOTIATION_INVITE } from "@/lib/negotiation-invite"
import { NEGOTIATION_NOTES } from "@/lib/negotiation-notes"
import { FINAL_CONTRACT } from "@/lib/final-contract"
import { SIGNATURE_CONTRACT } from "@/lib/signature-contract"
import { EXECUTED_CONTRACT } from "@/lib/executed-contract"
import { INITIATION } from "@/lib/initiation"
import { initiationStart } from "@/server/contract/initiation"
import { PAYMENT_TERMS } from "@/lib/payment-terms"
import { paymentTermsStart } from "@/server/payments/payment-terms"
import { DRAFT_INVOICE } from "@/lib/draft-invoice"
import { draftInvoiceStart } from "@/server/payments/draft-invoice"
import {
  executedStart,
  startExecutedRecord,
} from "@/server/contract/executed-contract"
import {
  signatureMissing,
  signatureStart,
} from "@/server/contract/signature-contract"
import { QA_CHECKLIST } from "@/lib/qa-checklist"
import { qaChecklistStart } from "@/server/testing/qa-checklist"
import { AS_BUILT_MODIFICATION } from "@/lib/as-built-modification"
import { TECHNICAL_AUTHORING } from "@/lib/technical-authoring"
import { TECHNICAL_DATA_PACKAGE } from "@/lib/technical-data-package"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { POST_TRANSIT_INSPECTION } from "@/lib/post-transit-inspection"
import { inspectionStart } from "@/server/delivery/post-transit-inspection"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { FINAL_BILLING } from "@/lib/final-billing"
import { acceptanceStart } from "@/server/delivery/site-acceptance"
import { certificateStart } from "@/server/delivery/handover-certificate"
import { TRAINING_SYLLABUS } from "@/lib/training-syllabus"
import { trainingStart } from "@/server/support/training-syllabus"
import { SUPPORT_TRACKER } from "@/lib/support-tracker"
import { trackerStart } from "@/server/support/support-tracker"
import { FINAL_OPERATIONAL_AUDIT } from "@/lib/final-operational-audit"
import { auditStart } from "@/server/support/final-operational-audit"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { closureStart } from "@/server/support/project-ledger-closure"
import { MDS_1_2 } from "@/lib/asset-marketing-brief"
import { assetMarketingBriefStart } from "@/server/marketing/asset-marketing-brief"
import {
  RENDERING_EXECUTION,
  renderingExecutionStart,
} from "@/server/rendering/rendering-execution"
import {
  ASSET_MANIFEST,
  assetManifestStart,
} from "@/server/rendering/asset-manifest"
import { billingStart } from "@/server/delivery/final-billing"
import { LESSONS_LEARNED } from "@/lib/lessons-learned"
import { lessonsStart } from "@/server/documentation/lessons-learned"
import { HANDOVER_NOTICE } from "@/lib/handover-notice"
import { handoverStart } from "@/server/documentation/handover-notice"
import { waybillStart } from "@/server/delivery/dispatch-waybill"
import { packageStart } from "@/server/documentation/technical-data-package"
import { authoringStart } from "@/server/documentation/technical-authoring"
import { asBuiltStart } from "@/server/records/as-built-modification"
import { finalContractStart } from "@/server/contract/final-contract"
import { negotiationNotesStart } from "@/server/contract/negotiation-notes"
import {
  missingToInvite as negotiationMissing,
  negotiationInviteStart,
} from "@/server/contract/negotiation-invite"
import { clientAttendees as inviteesFromClient } from "@/server/meetings/calendar-invite"
import { KICKOFF_INVITE } from "@/lib/kickoff-invite"
import {
  hasRosteredEngineers,
  kickoffInviteStart,
  missingToKickoff,
} from "@/server/team/kickoff-invite"
import { KICKOFF_NOTES } from "@/lib/kickoff-notes"
import { kickoffMinutesStart } from "@/server/team/kickoff-notes"
import { DESIGN_BRIEF, designBriefStart } from "@/lib/design-brief"
import {
  LIFE_PHASE_REQUIREMENTS,
  lifePhaseRequirementsStart,
} from "@/server/design/life-phase-requirements"
import {
  EVOKED_FUNCTIONS,
  evokedFunctionsStart,
} from "@/server/design/evoked-functions"
import {
  EVOKED_MORPHOLOGICAL_MATRIX,
  evokedMatrixStart,
} from "@/server/design/evoked-morphological-matrix"
import {
  MORPHOLOGICAL_MATRIX,
  matrixStart,
} from "@/server/design/morphological-matrix"
import {
  FINAL_ORGAN_STRUCTURE,
  finalOrganStructureStart,
} from "@/server/design/final-organ-structure"
import {
  CONCEPT_SYNTHESIS,
  EVOKED_CONCEPT_SYNTHESIS,
  conceptSynthesisStart,
  evokedConceptSynthesisStart,
} from "@/server/design/concept-synthesis"
import {
  DETAILED_CONSTRUCTIONAL_REQUIREMENTS,
  detailedConstructionalRequirementsStart,
} from "@/server/design/constructional-requirements"
import {
  ELABORATE_CONSTRUCTIONAL_STRUCTURE,
  elaborateConstructionalStructureStart,
} from "@/server/design/elaborate-constructional-structure"
import {
  PRELIMINARY_CONSTRUCTIONAL_LAYOUT,
  preliminaryConstructionalLayoutStart,
} from "@/server/design/preliminary-constructional-layout"
import {
  DEFINITIVE_CONSTRUCTIONAL_LAYOUT,
  definitiveConstructionalLayoutStart,
} from "@/server/design/definitive-constructional-layout"
import {
  PART_DEFINITIVE_SPECIFICATION,
  partDefinitiveSpecificationStart,
} from "@/server/design/part-definitive-specification"
import { withKeptRowCounts } from "@/server/records/kept-rows"
import { scoreGridStart } from "@/server/records/score-grid-sources"
import { DRAFTING_ASSIGNMENT } from "@/lib/drafting-assignment"
import { EDDMS_HUB } from "@/lib/eddms-hub"
import { eddmsHubStart } from "@/server/drafting/eddms-hub"
import {
  DRAFTING_EXECUTION,
  draftingExecutionStart,
} from "@/server/drafting/drafting-execution"
import {
  MASTER_MODEL_DECOMPOSITION,
  masterModelStart,
} from "@/server/drafting/model-decomposition"
import { LOCKED_BASELINE } from "@/lib/locked-baseline"
import { draftingAssignmentStart } from "@/server/team/drafting-assignment"
import { lockedBaselineStart } from "@/server/team/locked-baseline"
import {
  readsAsClient,
  toolAsShown,
  withoutInternalValues,
} from "@imhogen/engine/records/shown-fields"
import { fieldsOff, withoutFieldsOff } from "@imhogen/engine/records/only-when"
import { systemFillsOf } from "@/server/records/fills"
import { previewStates } from "@/server/pdf/previews"
import { ncrPreviewSources } from "@/server/quality/ncrs"
import { REWORK_ORDER } from "@/lib/rework-order"
import { reworkPreviewSources } from "@/server/quality/rework"
import { RELEASE_CERTIFICATE } from "@/lib/release-certificate"
import { releasePreviewSources } from "@/server/quality/release"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import { deliveryStart } from "@/server/quality/delivery"
import { getRecordScreen } from "@/server/records/screen"
import {
  conceptGridOptionsOf,
  firstFree,
  liveColumnOptionsOf,
  pickedMapsOf,
  liveOptionsOf,
  pickPreviewSources,
} from "@imhogen/engine/records/options-from"
import { recordRowPreviews } from "@imhogen/engine/records/record-rows"
import { BILLING_TRIGGER } from "@/lib/billing-trigger"
import { milestoneValueOptions } from "@/server/payments/billing-trigger"
import { CycleList } from "@/components/cycle-list"
import { InvoiceFile } from "@/components/invoice-file"
import { PaidBadge } from "@/components/paid-badge"
import { APPROVED_INVOICE, invoicePath } from "@/lib/approved-invoice"
import { shownInvoice } from "@/server/payments/approved-invoice"
import { TRANSMITTED_INVOICE } from "@/lib/transmitted-invoice"
import { DELIVERY_TRANSMITTAL } from "@/lib/delivery-transmittal"
import { PRESENTATION_INVITE } from "@/lib/presentation-invite"
import { PRESENTATION_NOTES } from "@/lib/presentation-notes"
import { CLIENT_FEEDBACK } from "@/lib/client-feedback"
import { clientFeedbackStart } from "@/server/review/client-feedback"
import { REVISION_LOG } from "@/lib/revision-log"
import { revisionLogStart } from "@/server/review/revision-log"
import { SCOPE_ASSESSMENT } from "@/lib/scope-assessment"
import { scopeAssessmentStart } from "@/server/review/scope-assessment"
import { REVISION_TICKETS } from "@/lib/revision-tickets"
import { REVISED_TDP } from "@/lib/revised-tdp"
import { revisedTdpStart } from "@/server/review/revised-tdp"
import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import { acceptanceFormStart } from "@/server/review/acceptance-form"
import { INVENTORY_LEDGER } from "@/lib/inventory-ledger"
import { PROCUREMENT_LIST } from "@/lib/procurement-list"
import { inventoryLedgerStart } from "@/server/procurement/inventory-ledger"
import { procurementListStart } from "@/server/procurement/procurement-list"
import { revisionTicketsStart } from "@/server/review/revision-tickets"
import {
  asColumnWriter,
  columnsWrittenBy,
} from "@imhogen/engine/records/column-writers"
import { reviewingTurn } from "@imhogen/engine/records/signatures"
import { haltedFor } from "@/server/permissions/work-halted"
import { presentationNotesStart } from "@/server/review/presentation-notes"
import {
  missingToPresent,
  presentationInviteStart,
} from "@/server/review/presentation-invite"
import { deliveryTransmittalStart } from "@/server/review/delivery-transmittal"
import { fillText } from "@imhogen/engine/tools/placeholders"
import { transmittedInvoiceStart } from "@/server/payments/transmitted-invoice"
import { PAYMENT_RECEIPT, receiptPath } from "@/lib/payment-receipt"
import {
  paymentReceiptStart,
  shownReceipt,
} from "@/server/payments/payment-receipt"
import { UNBLOCK_NOTICE } from "@/lib/unblock-notice"
import { TECHNICAL_NOTES } from "@/lib/technical-notes"
import { technicalNotesStart } from "@/server/team/technical-notes"
import { RESOURCE_REQUEST } from "@/lib/resource-request"
import { resourceRequestStart } from "@/server/team/resource-request"
import { TEAM_ASSIGNMENT } from "@/lib/team-assignment"
import { assignmentStart } from "@/server/team/team-assignment"
import { withPeopleOptions } from "@imhogen/engine/records/people-options"
import { unblockStart } from "@/server/payments/unblock-notice"
import {
  clientEmailOf,
  isClientEmail,
  keptFields,
} from "@/server/records/client-email"
import { inheritedValues } from "@imhogen/engine/records/inherited"
import { systemValuesOf } from "@/server/records/system-values"
import { listComments, type Comment } from "@imhogen/engine/comments/comments"
import { UnknownToolError } from "@imhogen/engine/records/validate"

import {
  approveRecordAction,
  chooseMeetingTimeAction,
  confirmMeetingAction,
  checkSignatureAction,
  proposeMeetingTimeAction,
  readyForMeetingAction,
  saveDraftAction,
  sendAlignmentInviteAction,
  sendBackRecordAction,
  sendCalendarInviteAction,
  sendMeetingTimesAction,
  signFieldAction,
  signRowAction,
  submitRecordAction,
  withdrawRecordAction,
  resubmitClientRequestAction,
  sendAcknowledgementAction,
  sendSignatureRequestAction,
  sendTransmittalAction,
  sendTransmittedInvoiceAction,
  sendPaymentReceiptAction,
  sendDeliveryTransmittalAction,
  sendAcceptanceFormAction,
  requestFurtherRevisionsAction,
  sendPresentationInviteAction,
  sendNegotiationInviteAction,
  sendKickoffInviteAction,
  retryAcknowledgementAction,
  raiseRecordAction,
} from "./actions"
import { requestChangeAction } from "../../actions"

import { addCommentAction, resolveCommentAction } from "./comment-actions"
import { projectNav } from "../../sidebar"

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

// Short, so the document control fits one row. Every time is UTC, which is
// also Ghana's local time, the zone the people using the ERM work in.
function time(value: Date | null) {
  return value ? when.format(value) : "-"
}

function duration(seconds: number | null) {
  if (seconds === null) {
    return ""
  }

  const minutes = Math.round(seconds / 60)

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  if (hours === 0) {
    return ` (${minutes} min)`
  }

  return rest === 0 ? ` (${hours} h)` : ` (${hours} h ${rest} min)`
}

// A sheet's section title without its number, such as "3.0 Signature status
// tracker" read as "Signature status tracker".
function unnumbered(title: string) {
  return title.replace(/^\d+(\.\d+)*\s+/, "")
}

// A person in the document control: the name, with the role as a badge.
function person(who: DocumentControl["preparedBy"]) {
  if (!who) {
    return { value: "Not assigned" }
  }

  return { value: who.name, badge: who.role ?? undefined }
}

// A record's state as stored. The screen's "notStarted" has no record.
function toState(state: string): RecordState {
  return recordStates.find((each) => each === state) ?? "draft"
}

// D1.1's files the client added or took off the last time they sent it again,
// by name. An added file is named from D1.1's current list.
function changedFilesOf(
  changes: ClientChanges | null,
  values: FormValues
): ChangedFile[] {
  if (!changes) {
    return []
  }

  const current = clientFilesPayload.parse(values).attachedFiles

  const removed = clientFilesPayload.parse({
    attachedFiles: changes.removedFiles,
  }).attachedFiles

  return [
    ...current
      .filter((file) => changes.addedFiles.includes(file.fileLink))
      .map((file) => ({ name: file.label, change: "Added" as const })),
    ...removed.map((file) => ({
      name: file.label,
      change: "Removed" as const,
    })),
  ]
}

// What a tool with no record yet starts its writer from. Empty for a tool
// that starts blank.
async function startOf(
  toolId: string,
  projectId: string,
  writer: { id: string; name: string },
  cycle: number
): Promise<FormValues> {
  switch (toolId) {
    case FEASIBILITY: {
      // SAFETY: the start is built for this tool's own fields.
      return (await feasibilityStart(getDatabase(), projectId)) as FormValues
    }

    case COST_ESTIMATION: {
      // SAFETY: the start is built for this tool's own fields.
      return (await costStart(getDatabase(), projectId)) as FormValues
    }

    case PROJECT_BRIEF: {
      // SAFETY: the start is built for this tool's own fields.
      return (await briefStart(getDatabase(), projectId)) as FormValues
    }

    case T3_QUOTE: {
      // SAFETY: the start is built for this tool's own fields.
      return quoteStart() as FormValues
    }

    case HANDOFF: {
      // SAFETY: the start is built for this tool's own fields.
      return (await handoffStart(getDatabase(), projectId)) as FormValues
    }

    case STANDARD_CONTRACT: {
      // SAFETY: the start is built for this tool's own fields.
      return (await contractStart(getDatabase(), projectId)) as FormValues
    }

    case INITIAL_DRAFT: {
      // SAFETY: the start is built for this tool's own fields.
      return (await draftStart(getDatabase(), projectId)) as FormValues
    }

    case PM_REVIEW: {
      // SAFETY: the start is built for this tool's own fields.
      return (await pmReviewStart(getDatabase(), projectId)) as FormValues
    }

    case FINANCE_REVIEW: {
      // SAFETY: the start is built for this tool's own fields.
      return financeReviewStart() as FormValues
    }

    case EXECUTIVE_REVIEW: {
      // SAFETY: the start is built for this tool's own fields.
      return executiveReviewStart() as FormValues
    }

    case BASELINE: {
      // SAFETY: the start is built for this tool's own fields.
      return (await baselineStart(getDatabase(), projectId)) as FormValues
    }

    case TRANSMITTAL: {
      // SAFETY: the start is built for this tool's own fields.
      return (await transmittalStart(getDatabase(), projectId)) as FormValues
    }

    case NEGOTIATION_INVITE: {
      const start = await negotiationInviteStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case KICKOFF_INVITE: {
      const start = await kickoffInviteStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case KICKOFF_NOTES: {
      const start = await kickoffMinutesStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DRAFTING_ASSIGNMENT: {
      const start = await draftingAssignmentStart(
        getDatabase(),
        projectId,
        writer.name
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DESIGN_BRIEF: {
      return designBriefStart()
    }

    case EDDMS_HUB: {
      // SAFETY: the start is built for this tool's own fields.
      return eddmsHubStart() as FormValues
    }

    case MASTER_MODEL_DECOMPOSITION: {
      const start = await masterModelStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DRAFTING_EXECUTION: {
      const start = await draftingExecutionStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DELIVERY_TRANSMITTAL: {
      const start = await deliveryTransmittalStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PRESENTATION_INVITE: {
      const start = await presentationInviteStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case REVISION_LOG: {
      const start = await revisionLogStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case SCOPE_ASSESSMENT: {
      const start = await scopeAssessmentStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case REVISION_TICKETS: {
      const start = await revisionTicketsStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case REVISED_TDP: {
      // SAFETY: the start is built for this tool's own fields.
      return revisedTdpStart(cycle) as FormValues
    }

    case PROCUREMENT_LIST: {
      // SAFETY: the start is built for this tool's own fields.
      return procurementListStart() as FormValues
    }

    case INVENTORY_LEDGER: {
      const start = await inventoryLedgerStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case ACCEPTANCE_FORM: {
      const start = await acceptanceFormStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case CLIENT_FEEDBACK: {
      const start = await clientFeedbackStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PRESENTATION_NOTES: {
      const start = await presentationNotesStart(
        getDatabase(),
        projectId,
        cycle
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case LIFE_PHASE_REQUIREMENTS: {
      const start = await lifePhaseRequirementsStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case EVOKED_FUNCTIONS: {
      const start = await evokedFunctionsStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case MORPHOLOGICAL_MATRIX: {
      const start = await matrixStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case FINAL_ORGAN_STRUCTURE: {
      const start = await finalOrganStructureStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case EVOKED_MORPHOLOGICAL_MATRIX: {
      const start = await evokedMatrixStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case CONCEPT_SYNTHESIS: {
      const start = await conceptSynthesisStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case EVOKED_CONCEPT_SYNTHESIS: {
      const start = await evokedConceptSynthesisStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DETAILED_CONSTRUCTIONAL_REQUIREMENTS: {
      const start = await detailedConstructionalRequirementsStart(
        getDatabase(),
        projectId
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case ELABORATE_CONSTRUCTIONAL_STRUCTURE: {
      const start = await elaborateConstructionalStructureStart(
        getDatabase(),
        projectId
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PRELIMINARY_CONSTRUCTIONAL_LAYOUT: {
      const start = await preliminaryConstructionalLayoutStart(
        getDatabase(),
        projectId
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DEFINITIVE_CONSTRUCTIONAL_LAYOUT: {
      const start = await definitiveConstructionalLayoutStart(
        getDatabase(),
        projectId
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PART_DEFINITIVE_SPECIFICATION: {
      // SAFETY: the start is built for this tool's own fields.
      return partDefinitiveSpecificationStart() as FormValues
    }

    case LOCKED_BASELINE: {
      const start = await lockedBaselineStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case NEGOTIATION_NOTES: {
      const start = await negotiationNotesStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case FINAL_CONTRACT: {
      const start = await finalContractStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DELIVERY_AUTHORIZATION: {
      const start = await deliveryStart(getDatabase(), projectId, writer.name)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case QA_CHECKLIST: {
      const start = await qaChecklistStart(
        getDatabase(),
        projectId,
        writer.name
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case AS_BUILT_MODIFICATION: {
      const start = await asBuiltStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case TECHNICAL_AUTHORING: {
      // SAFETY: the start is built for this tool's own fields.
      return authoringStart() as FormValues
    }

    case TECHNICAL_DATA_PACKAGE: {
      // SAFETY: the start is built for this tool's own fields.
      return packageStart(writer.name) as FormValues
    }

    case LESSONS_LEARNED: {
      // SAFETY: the start is built for this tool's own fields.
      return (await lessonsStart(getDatabase(), projectId)) as FormValues
    }

    case HANDOVER_NOTICE: {
      // SAFETY: the start is built for this tool's own fields.
      return (await handoverStart(getDatabase(), projectId)) as FormValues
    }

    case DISPATCH_WAYBILL: {
      // SAFETY: the start is built for this tool's own fields.
      return (await waybillStart(getDatabase(), projectId)) as FormValues
    }

    case POST_TRANSIT_INSPECTION: {
      // SAFETY: the start is built for this tool's own fields.
      return (await inspectionStart(getDatabase(), projectId)) as FormValues
    }

    case SITE_ACCEPTANCE: {
      // SAFETY: the start is built for this tool's own fields.
      return (await acceptanceStart(getDatabase(), projectId)) as FormValues
    }

    case HANDOVER_CERTIFICATE: {
      // SAFETY: the start is built for this tool's own fields.
      return (await certificateStart(getDatabase(), projectId)) as FormValues
    }

    case FINAL_BILLING: {
      // SAFETY: the start is built for this tool's own fields.
      return (await billingStart(getDatabase(), projectId)) as FormValues
    }

    case TRAINING_SYLLABUS: {
      // SAFETY: the start is built for this tool's own fields.
      return (await trainingStart(getDatabase(), projectId)) as FormValues
    }

    case SUPPORT_TRACKER: {
      // SAFETY: the start is built for this tool's own fields.
      return (await trackerStart(getDatabase(), projectId)) as FormValues
    }

    case FINAL_OPERATIONAL_AUDIT: {
      // SAFETY: the start is built for this tool's own fields.
      return (await auditStart(
        getDatabase(),
        projectId,
        writer.name
      )) as FormValues
    }

    case PROJECT_CLOSURE: {
      // SAFETY: the start is built for this tool's own fields.
      return (await closureStart(getDatabase(), projectId)) as FormValues
    }

    case MDS_1_2: {
      // SAFETY: the start is built for this tool's own fields.
      return assetMarketingBriefStart() as FormValues
    }

    case ASSET_MANIFEST: {
      const start = await assetManifestStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case RENDERING_EXECUTION: {
      // SAFETY: the start is built for this tool's own fields.
      return renderingExecutionStart() as FormValues
    }

    case SIGNATURE_CONTRACT: {
      const start = await signatureStart(getDatabase(), projectId, writer.name)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case EXECUTED_CONTRACT: {
      const start = await executedStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case INITIATION: {
      const start = await initiationStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PAYMENT_TERMS: {
      const start = await paymentTermsStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case DRAFT_INVOICE: {
      const start = await draftInvoiceStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case TRANSMITTED_INVOICE: {
      const start = await transmittedInvoiceStart(
        getDatabase(),
        projectId,
        cycle
      )

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case PAYMENT_RECEIPT: {
      const start = await paymentReceiptStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case UNBLOCK_NOTICE: {
      const start = await unblockStart(getDatabase(), projectId, cycle)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case TECHNICAL_NOTES: {
      const start = await technicalNotesStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case RESOURCE_REQUEST: {
      const start = await resourceRequestStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    case TEAM_ASSIGNMENT: {
      const start = await assignmentStart(getDatabase(), projectId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }

    default: {
      // A score grid starts on its source's concepts, such as P4.3's
      // syntheses from P4.2a; any other tool starts empty.
      const start = await scoreGridStart(getDatabase(), projectId, toolId)

      // SAFETY: the start is built for this tool's own fields.
      return start as FormValues
    }
  }
}

// A comment as the screen shows it, with its time as text.
function shownComment(comment: Comment) {
  return {
    id: comment.id,
    authorName: comment.authorName,
    authorRole: comment.authorRole,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  }
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; toolId: string }>
  searchParams: Promise<{ cycle?: string | string[] }>
}) {
  const { projectId, toolId } = await params
  const session = await requireSession()

  // A tool run once per payment milestone names the milestone's cycle in the
  // address, such as ?cycle=2. Anything else shows the cycle in progress.
  const cycle = z.coerce
    .number()
    .int()
    .min(1)
    .optional()
    .catch(undefined)
    .parse((await searchParams).cycle)

  // An id that cannot be a project looks the same as one that is not found.
  if (!z.uuid().safeParse(projectId).success) {
    notFound()
  }

  // A link to a tool under its old ID, such as CATK1.1, opens it under its
  // new one.
  const renamed = renamedTool(decodeURIComponent(toolId))

  if (renamed) {
    redirect(
      `/projects/${projectId}/tools/${renamed}${cycle ? `?cycle=${cycle}` : ""}`
    )
  }

  let view

  try {
    view = await getRecordScreen(
      getDatabase(),
      session.user.id,
      projectId,
      toolId,
      cycle
    )
  } catch (error) {
    if (error instanceof PermissionDeniedError) {
      return noAccess(session.user, projectId, toolId)
    }

    if (error instanceof UnknownToolError) {
      notFound()
    }

    throw error
  }

  const tool = registeredTools.find((each) => each.id === toolId)

  if (!tool) {
    notFound()
  }

  // D2.12 after a contract signed in the app starts its draft, the first
  // time the CA opens it, with the signed contract and signing log the app
  // makes. The screen is read again either way, since someone else may have
  // started it meanwhile.
  if (toolId === EXECUTED_CONTRACT && !view.record && view.can.write) {
    await startExecutedRecord(getDatabase(), session.user.id, projectId)

    view = await getRecordScreen(
      getDatabase(),
      session.user.id,
      projectId,
      toolId,
      cycle
    )
  }

  // The signer whose turn it is opening the record for the first time once
  // it can be signed, such as the client on D2.11, is kept as when they
  // viewed it; so is the client first opening a sent D6.1.
  if (
    view.record &&
    ((await recordViewed({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: { recordId: view.record.id },
    })) ||
      (await recordClientOpened({
        ctx: { database: getDatabase(), actor: session.user.id },
        input: { recordId: view.record.id },
      })))
  ) {
    view = await getRecordScreen(
      getDatabase(),
      session.user.id,
      projectId,
      toolId,
      cycle
    )
  }

  // A tool cannot be opened until the tool before it is locked. Its address
  // leads back to the project, where its tile says what it waits on.
  if (view.waiting) {
    redirect(`/projects/${projectId}`)
  }

  const canInvite = await isItAdmin(session.user.id)

  // The sidebar's tree of the project's tools.
  let overview = null

  try {
    overview = await getProjectOverview(
      getDatabase(),
      session.user.id,
      projectId,
      registeredTools
    )
  } catch (error) {
    if (!(error instanceof PermissionDeniedError)) {
      throw error
    }
  }

  // A tool of many records, such as D7.3, opens on its list of records,
  // grouped by what each was raised for, with New to raise another; a
  // record opens at its cycle.
  const many = tool.manyRecords

  if (many && (cycle === undefined || !view.record)) {
    const list = await recordListOf(
      getDatabase(),
      session.user.id,
      projectId,
      toolId
    )

    const raisedLabel =
      tool.fields.find((field) => field.key === many.field)?.label ?? "Row"

    return (
      <>
        <MobileBar className="xl:hidden" canInvite={canInvite} />
        <div className="drafting-grid min-h-svh py-[var(--inset)]">
          <AppSidebar
            name={session.user.name}
            canInvite={canInvite}
            project={overview ? projectNav(overview) : undefined}
          />
          <main className="table-wide table-home">
            <BackLink
              href={`/projects/${projectId}`}
              className="mb-3 border-y bg-background"
            >
              {view.project.name}
            </BackLink>
            <PageSheet
              title={`${tool.id} ${tool.name}`}
              actions={
                list.raisable && (
                  <RaiseRecord
                    projectId={projectId}
                    toolId={toolId}
                    noun={list.noun}
                    label={raisedLabel}
                    options={list.raisable}
                    picksDay={list.picksDay}
                    listsDays={list.listsDays}
                    picksName={list.picksName}
                    raise={raiseRecordAction}
                  />
                )
              }
            >
              <RecordList
                href={`/projects/${projectId}/tools/${toolId}`}
                noun={list.noun}
                groups={list.groups}
                startedBy={many.startsOnLock ? many.needsLocked : undefined}
              />
            </PageSheet>
          </main>
        </div>
      </>
    )
  }

  // D1.1 marks what the client changed the last time they sent it again,
  // until the next change request is approved. Whoever reached this screen
  // may read D1.1.
  const clientChanges =
    toolId === "D1.1" && view.state === "locked"
      ? await clientChangesOf(getDatabase(), session.user.id, projectId)
      : null

  const clientRequest = await getClientRequestPreview(
    getDatabase(),
    session.user.id,
    projectId,
    clientChanges?.answers
  )

  // D1.2 shows where the request came from, read live, whether or not it has
  // a record yet.
  const details =
    toolId === "D1.2"
      ? await getRequestDetails(getDatabase(), session.user.id, projectId)
      : null

  const hasRecord = view.record !== null

  // The form shows each signature with the signer's name; everything else on
  // this page reads the record as stored, with ids (view.record.payload).
  // SAFETY: a saved payload was checked against the tool's definition when it
  // was written, so each value has the type its field holds.
  const values = (view.record?.shown ?? {}) as FormValues

  // D1.1 is the client's web form. Everyone who may read it sees the answers.
  // The client changes it only after a change request was approved, when it
  // is a draft again.
  const webForm = toolId === "D1.1"

  const editingWebForm =
    webForm && view.state === "draft" && view.can.write
      ? await clientAnswersOf(getDatabase(), session.user.id, projectId)
      : null

  // D1.2 has its own screen: the files, the three checks and the decision. It
  // opens before D1.2 has a record, for the person who may write it.
  const triage =
    toolId === "D1.2" && details && (hasRecord || view.can.write)
      ? details
      : null

  // D1.4 starts from the standard email, filled in from the web request, and
  // shows the client's address. Nothing is saved until the OM edits it. The
  // person who may approve D1.4, the PM, sends it.
  let formValues = values

  let send:
    | {
        missing: string[]
        run:
          | typeof sendAcknowledgementAction
          | typeof sendTransmittalAction
          | typeof sendNegotiationInviteAction
          | typeof sendKickoffInviteAction
          | typeof sendSignatureRequestAction
          | typeof sendTransmittedInvoiceAction
          | typeof sendDeliveryTransmittalAction
          | typeof sendAcceptanceFormAction
          | typeof sendPresentationInviteAction
          | typeof sendPaymentReceiptAction
        label?: string
        done?: string
      }
    | undefined

  // Once sent, D1.4 shows whether the client got it. After a bounce, or no
  // answer in time, the PM corrects the address and retries; everyone else
  // is told the PM knows.
  let deliveryChip: ReactNode

  let deliveryBox: ReactNode

  if (toolId === ACKNOWLEDGEMENT) {
    const draft = await acknowledgementDraft(getDatabase(), projectId)

    formValues = {
      ...(view.record ? values : { subject: draft.subject, body: draft.body }),
      // Once sent, what was recorded; before, the web request's address and
      // the project's OM.
      sentTo:
        sendableOf(view.record?.payload ?? {}).sentTo ?? draft.sentTo ?? "",
      sentBy:
        sendableOf(view.record?.payload ?? {}).sentBy ?? draft.sentBy ?? "",
    }

    const mayStillSend =
      view.project.status === "active" &&
      (view.state === "draft" || view.state === "notStarted")

    const delivery =
      view.record && view.state === "locked"
        ? await acknowledgementDelivery(getDatabase(), view.record.id)
        : null

    if (delivery?.status) {
      deliveryChip = <DeliveryChip status={delivery.status} />
    }

    if (view.record && (delivery?.status === "Bounced" || delivery?.retry)) {
      const what =
        delivery.status === "Bounced"
          ? "This email bounced."
          : "Delivery of this email could not be confirmed."

      const mayRetry =
        delivery.retry &&
        view.project.status === "active" &&
        (await can(
          getDatabase(),
          session.user.id,
          projectId,
          toolId,
          "approve"
        ))

      deliveryBox = mayRetry ? (
        <RetryEmail
          recordId={view.record.id}
          sentTo={String(formValues.sentTo ?? "")}
          heading={`${what} Correct the address and try again.`}
          retry={retryAcknowledgementAction}
        />
      ) : (
        <p role="status" data-tone="error" className="note-panel text-sm">
          {what} The Project Manager has been told.
        </p>
      )
    }

    if (
      mayStillSend &&
      (await can(getDatabase(), session.user.id, projectId, toolId, "approve"))
    ) {
      send = {
        missing: view.record
          ? missingToSend(draft.sentTo, sendableOf(view.record.payload))
          : ["the Onboarding Manager has not started the email yet"],
        run: sendAcknowledgementAction,
      }
    }
  }

  // D2.7: the CA sends the draft contract while D2.7 is a draft not yet
  // sent. Once sent, D2.7 waits for the client's reply.
  if (
    toolId === TRANSMITTAL &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted") &&
    !view.record?.payload.sentBy
  ) {
    const { sentTo } = await acknowledgementDraft(getDatabase(), projectId)

    send = {
      missing: view.record
        ? transmittalMissing(sentTo, view.record.payload)
        : ["choose whether to follow up after 3 days"],
      run: sendTransmittalAction,
    }
  }

  // D2.11: the CA sends the final contract for signature while D2.11 is a
  // draft not yet sent. Once sent, it waits for the signatures.
  if (
    toolId === SIGNATURE_CONTRACT &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted") &&
    !view.record?.payload.dispatchConfirmed
  ) {
    send = {
      missing: await signatureMissing(
        getDatabase(),
        projectId,
        view.record?.payload ?? {}
      ),
      run: sendSignatureRequestAction,
      done: "Sent for signature.",
    }
  }

  // D3.6: the FO sends the approved invoice while D3.6 is a draft, which
  // locks it. With no record yet, Send saves the starting values first.
  // Sent To and the message change as the FO types, so the server says
  // what still stops it when Send is pressed.
  if (
    toolId === TRANSMITTED_INVOICE &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    send = {
      missing: [],
      run: sendTransmittedInvoiceAction,
      label: "Send invoice",
      done: "Invoice sent.",
    }
  }

  // D3.9: the FO sends the payment receipt while D3.9 is a draft, which
  // locks it. With no record yet, Send saves the starting values first,
  // which gives the receipt its number.
  if (
    toolId === PAYMENT_RECEIPT &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    send = {
      missing: [],
      run: sendPaymentReceiptAction,
      label: "Send receipt",
      done: "Receipt sent.",
    }
  }

  // D6.1: the PM sends the Technical Data Package while D6.1 is a draft,
  // which locks it. With no record yet, Send saves the starting values
  // first. Send runs Submit's checks, so the server says what stops it.
  if (
    toolId === DELIVERY_TRANSMITTAL &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    send = {
      missing: [],
      run: sendDeliveryTransmittalAction,
      label: "Send package",
      done: "Package sent.",
    }
  }

  // D6.10: the HE sends the acceptance form to the client while D6.10 is a
  // draft not yet sent. With no record yet, Send saves the starting values
  // first. Once sent, it waits for the client.
  if (
    toolId === ACCEPTANCE_FORM &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted") &&
    !view.record?.payload.dispatchConfirmed
  ) {
    send = {
      missing: [],
      run: sendAcceptanceFormAction,
      label: "Send to client",
      done: "Sent to the client.",
    }
  }

  // D6.2: the PM sends the presentation's calendar invite while D6.2 is a
  // draft, and again after changing 1.0, which updates the same meeting.
  // Sending never locks it: the PM submits once the client has accepted.
  if (
    toolId === PRESENTATION_INVITE &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    const hasClient =
      (await inviteesFromClient(getDatabase(), projectId)).length > 0

    // Before the first save, the screen shows the start, so Send says only
    // what the start leaves out.
    send = {
      missing: missingToPresent(
        view.record?.payload ??
          (await presentationInviteStart(getDatabase(), projectId)),
        new Date(),
        hasClient
      ),
      run: sendPresentationInviteAction,
      label: "Send invite",
      done: "Invite sent.",
    }
  }

  // D2.8: the CA sends the meeting's calendar invite while D2.8 is a draft,
  // and again after changing 1.0, which updates the same meeting.
  if (
    toolId === NEGOTIATION_INVITE &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    const hasClient =
      (await inviteesFromClient(getDatabase(), projectId)).length > 0

    send = {
      missing: negotiationMissing(
        view.record?.payload ?? {},
        new Date(),
        hasClient
      ),
      run: sendNegotiationInviteAction,
      label: "Send calendar invite",
      done: "Invite sent.",
    }
  }

  // D4.6: the PM sends the kick-off invite to D4.3's rostered engineers
  // while D4.6 is a draft, and again after a change, which updates the same
  // meeting.
  if (
    toolId === KICKOFF_INVITE &&
    view.project.status === "active" &&
    view.can.write &&
    (view.state === "draft" || view.state === "notStarted")
  ) {
    send = {
      missing: missingToKickoff(
        view.record?.payload ?? {},
        new Date(),
        await hasRosteredEngineers(getDatabase(), projectId)
      ),
      run: sendKickoffInviteAction,
      label: "Send invite",
      done: "Invite sent.",
    }
  }

  // D1.7 starts from D1.6's agenda and invited attendees. Nothing is saved
  // until the OM saves.
  if (toolId === MEETING_NOTES && !view.record && view.can.write) {
    formValues = notesStart(await lockedCalendar(getDatabase(), projectId))
  }

  // D1.8: 1.0 and 4.0 come from who submitted and when, and each 2.0 row
  // shows the client's own technical answer beneath its category.
  let sheetTool: ToolDefinition = tool

  // Once what a tool sends has gone, such as D2.7's email, the fields it
  // sent read as text, as the system's do.
  const frozen = tool.freezesOnceSet

  if (frozen && view.record?.payload[frozen.field] !== undefined) {
    sheetTool = {
      ...tool,
      fields: tool.fields.map((field) =>
        frozen.fields.includes(field.key) && field.type !== "table"
          ? { ...field, systemFilled: true }
          : field
      ),
    }
  }

  if (toolId === NEEDS_ASSESSMENT) {
    const answers = await clientTechnicalAnswers(getDatabase(), projectId)

    sheetTool = {
      ...tool,
      fields: tool.fields.map((field) =>
        field.type === "table" && field.key === "constraints"
          ? { ...field, rowNotes: answers }
          : field
      ),
    }
  }

  // D1.13: the scope's metadata and routing are the system's. The client
  // chooses the alignment meeting's time on their own screen; the LE gets the
  // meeting's buttons beside the sheet.
  const alignment =
    toolId === SCOPE_OF_WORK
      ? await clientMeeting(getDatabase(), session.user.id, projectId)
      : null

  let meetingActions: ReactNode

  if (toolId === SCOPE_OF_WORK) {
    if (
      view.can.write &&
      view.state !== "locked" &&
      view.project.status === "active"
    ) {
      const saved = meetingOf(view.record?.payload ?? {})

      meetingActions = (
        <AlignmentMeetingActions
          recordId={view.record?.id}
          toSend={missingToSendTimes(saved)}
          toInvite={missingToConfirm(saved)}
          sentToClientAt={saved.sentToClientAt}
          inviteSentAt={saved.inviteSentAt}
          sendTimes={sendMeetingTimesAction}
          sendInvite={sendAlignmentInviteAction}
        />
      )
    }
  }

  // A select whose options are another tool's rows, such as D3.3's
  // milestones from D3.1, offers the project's rows, with those already
  // taken shown but not pickable; a new record starts on the first free one.
  // D3.3's Contractual Milestone Value follows the milestone picked.
  const live = await liveOptionsOf(
    getDatabase(),
    projectId,
    toolId,
    view.record?.id ?? null
  )

  if (live.size > 0) {
    const valueOf =
      toolId === BILLING_TRIGGER
        ? await milestoneValueOptions(
            getDatabase(),
            projectId,
            live.get("milestone")?.options ?? []
          )
        : undefined

    sheetTool = {
      ...sheetTool,
      fields: sheetTool.fields.map((field) => {
        const options = live.get(field.key)

        if (field.type === "select" && options) {
          return {
            ...field,
            options: options.options,
            systemOptions: options.taken.length > 0 ? options.taken : undefined,
            offStart: field.offStart && {
              ...field.offStart,
              start: options.start,
            },
          }
        }

        return valueOf &&
          field.key === "milestoneValue" &&
          field.type === "text"
          ? { ...field, shownFrom: { field: "milestone", values: valueOf } }
          : field
      }),
    }

    if (!view.record && view.can.write) {
      // SAFETY: each value is one of its select's options, a string.
      formValues = { ...(firstFree(live) as FormValues), ...formValues }
    }
  }

  // A table column whose options are another tool's rows, such as
  // P1.3's Source from P1.2's life phases, offers the project's rows; or
  // the rows of the record that matches this one, such as D8.1's
  // technicians from the same shift's D8.3.
  const liveColumns = await liveColumnOptionsOf(
    getDatabase(),
    projectId,
    toolId,
    view.record?.payload
  )

  if (liveColumns.size > 0) {
    sheetTool = {
      ...sheetTool,
      fields: sheetTool.fields.map((field) => {
        const columns = liveColumns.get(field.key)

        return field.type === "table" && columns
          ? {
              ...field,
              columns: field.columns.map((column) => {
                if (!columns.has(column.key)) {
                  return column
                }

                if (column.type === "select") {
                  return { ...column, options: columns.get(column.key)! }
                }

                if (column.type === "text") {
                  // SAFETY: the column is a text column and we only add
                  // suggestions (an optional string[]), preserving its shape.
                  return {
                    ...column,
                    suggestions: columns.get(column.key)!,
                  } as typeof column
                }

                return column
              }),
            }
          : field
      }),
    }
  }

  // A cell that starts from the other tool's row its row picks, such as
  // D7.3's Quantity from the D7.1 part, gets what each option gives it.
  const pickedMaps = await pickedMapsOf(getDatabase(), projectId, toolId)

  if (pickedMaps.size > 0) {
    sheetTool = {
      ...sheetTool,
      fields: sheetTool.fields.map((field) => {
        const maps = pickedMaps.get(field.key)

        return field.type === "table" && maps
          ? {
              ...field,
              columns: field.columns.map((column) =>
                "startsFrom" in column &&
                column.startsFrom &&
                maps.has(column.key)
                  ? {
                      ...column,
                      startsFrom: {
                        ...column.startsFrom,
                        take: { map: maps.get(column.key)! },
                      },
                    }
                  : column
              ),
            }
          : field
      }),
    }
  }

  // Per-row pick options for a concept-synthesis grid, read from the locked
  // morphological matrix (P4.1a for P4.2a, P4.1b for P4.2b).
  const conceptOptions = await conceptGridOptionsOf(
    getDatabase(),
    projectId,
    toolId
  )

  // A table that keeps the rows it started on from another tool, such as
  // P3b.2's evoked functions from P3b.1, knows how many there are.
  sheetTool = await withKeptRowCounts(getDatabase(), projectId, sheetTool)

  // A select of people, such as D4.2's engineers, lists them as they are now.
  sheetTool = await withPeopleOptions(getDatabase(), sheetTool, projectId)

  // A tool with no record yet starts its writer from what earlier tools hold.
  // D1.12: the critical risks from D1.11's register. D1.14: 4.0 from D1.13's
  // deliverables. D1.15: from D1.13 and D1.14. T3.D1.15a: from the standard
  // deliverables. D1.16: the terms, directives and checklist from the brief
  // and the sheet. D2.1: today, the project's PM, Ghana and GHS. D2.2: the
  // client's legal name and D1.15's figures. D2.3: the sheet's rows, and
  // D1.15's client dependencies on Tier 1. D2.4 and D2.5: the sheet's rows.
  // D2.6: the draft's contract value and duration. D2.10: D2.9's agreed
  // concessions. D2.11: the client contact, the HE and the script. D2.12:
  // the platform D2.11 was signed on. D2.14: D2.12's invoice number and the
  // advance due. D3.1: the sheet's milestones and terms, with D2.1's
  // advance % and currency. D3.4: the cycle's milestone line from D3.1, the
  // billing address and the VAT at D3.1's tax rate. D4.7: D4.6's meeting
  // date. P1.3: one requirement per P1.2 life phase. P3b.2: one row per
  // evoked function on P3b.1. P4.1a: one row per P3b.1 function. P4.1b: one
  // row per P3b.2 evoked function.
  if (!view.record && view.can.write) {
    formValues = {
      ...(await startOf(toolId, projectId, session.user, view.cycle)),
      ...formValues,
    }
  }

  // A tool nobody has saved yet shows what it takes from earlier tools, read
  // live as a draft's are, such as P4.4b's concept from P4.4a.
  if (!view.record) {
    // SAFETY: inherited values are built for the tool's own fields.
    formValues = {
      ...formValues,
      ...((await inheritedValues(getDatabase(), {
        projectId,
        toolId,
        cycle: view.cycle,
      })) as FormValues),
    }
  }

  // What the system fills, read live: D1.8's author and dates, D1.9 to D1.16's
  // metadata, D1.14's totals and D1.15's 1.0. The PDF shows the same.
  // SAFETY: the system's values are built for the tool's own fields.
  const system = (await systemValuesOf(
    getDatabase(),
    projectId,
    toolId,
    view.record ? { ...view.record, state: toState(view.state) } : null,
    view.can.write ? session.user.name : undefined,
    view.cycle
  )) as FormValues

  formValues = { ...formValues, ...system }

  // Never the fields the system keeps for its own steps, and for the client,
  // none of IMHOGEN's own fields, such as D2.8's hard limits. The server
  // already leaves their values out of what the client reads.
  const asClient = await readsAsClient(
    getDatabase(),
    session.user.id,
    projectId
  )

  // A table the system fills while one answer holds, such as D2.11's
  // signature tracker while the contract is signed in the app, reads as the
  // system's.
  sheetTool = {
    ...sheetTool,
    fields: sheetTool.fields.map((field) =>
      field.type === "table" &&
      field.readOnlyWhen &&
      formValues[field.readOnlyWhen.field] === field.readOnlyWhen.is
        ? { ...field, readOnly: true }
        : field
    ),
  }

  // Nor the fields this project does not ask for, such as D2.10's financial
  // re-check on a contract nobody negotiated.
  sheetTool = withoutFieldsOff(
    toolAsShown(sheetTool, { client: asClient }),
    await fieldsOff(getDatabase(), projectId, toolId, formValues)
  )

  if (asClient) {
    // SAFETY: only keys are taken out, so each value keeps its type.
    formValues = withoutInternalValues(toolId, formValues) as FormValues
  }

  // The [bracketed] names in fixed text the system fills, such as D2.1's
  // client name and total, read live and never stored.
  const fills = await systemFillsOf(
    getDatabase(),
    projectId,
    toolId,
    view.cycle
  )

  // A label the system fills in, such as D3.6's "(Day 1 of [N])".
  sheetTool = {
    ...sheetTool,
    fields: sheetTool.fields.map((field) =>
      field.label.includes("[")
        ? { ...field, label: fillText(field.label, fills) }
        : field
    ),
  }

  // A tool the client reads only once locked tells them so until then.
  const notSharedYet =
    tool.clientReadsOnceLocked &&
    view.state !== "locked" &&
    (await hiddenFromClient(getDatabase(), session.user.id, {
      projectId,
      toolId,
      state: "draft",
    }))

  // Who fills the tool in, named on its empty state for those who only read it.
  const startedBy = roleList(writingRoles(toolId))

  // Why the approver sent the draft back, for the person who writes it.
  const sentBack =
    view.record && view.can.write
      ? await sentBackReason(getDatabase(), {
          id: view.record.id,
          state: "draft",
        })
      : null

  // The team's comments on the record, for anyone on the team who may open
  // the tool. The client, and anyone else, gets none.
  const comments = view.record
    ? await listComments({
        ctx: { database: getDatabase(), actor: session.user.id },
        input: { recordId: view.record.id },
      })
    : null

  // D1.5: the client chooses a time on their own screen; the IMHOGEN team
  // works on the sheet.
  const meeting =
    toolId === MEETING_PROPOSAL
      ? {
          saved: proposalOf(view.record?.payload ?? {}),
          asClient:
            !view.can.write &&
            (await rolesOn(getDatabase(), session.user.id, projectId)).includes(
              "Client"
            ),
          context: await schedulingContext(getDatabase(), projectId),
        }
      : null

  // D1.6: the meeting from D1.5, the team to choose attendees from, and who
  // attends from the client.
  const agenda =
    toolId === CALENDAR_AGENDA
      ? {
          saved: agendaOf(view.record?.payload ?? {}),
          meeting: await meetingDetails(getDatabase(), projectId),
          team: await projectTeam(getDatabase(), projectId),
          client: (await clientAttendees(getDatabase(), projectId)).map(
            (each) => each.name
          ),
        }
      : null

  // The writer's button once the record is out of their hands. The server
  // decides who sees it: Withdraw only for whoever submitted it, while it
  // waits for approval; Request a change for a writer once it is locked.
  // Keyed: it is handed down into the sheet's row of buttons, a list.
  // D6.10, once sent and until the client signs: the client may ask for
  // further revisions instead, with a reason, which locks it and starts the
  // next review round. The server checks who asks.
  const asksForRevisions =
    toolId === ACCEPTANCE_FORM &&
    asClient &&
    view.project.status === "active" &&
    view.state === "draft" &&
    Boolean(view.record?.payload.dispatchConfirmed) &&
    !view.record?.payload.clientSignature

  const writerAction = !view.record ? undefined : asksForRevisions ? (
    <RequestChange
      key="request-revisions"
      recordId={view.record.id}
      request={requestFurtherRevisionsAction}
      labels={{
        button: "Request further revisions",
        reason: "What still needs to change?",
        send: "Send to IMHOGEN",
      }}
      inSheet
    />
  ) : view.can.withdraw ? (
    <WithdrawRecord
      key="withdraw"
      recordId={view.record.id}
      withdraw={withdrawRecordAction}
    />
  ) : view.can.requestChange ? (
    <RequestChange
      key="request-change"
      recordId={view.record.id}
      request={requestChangeAction}
      inSheet
    />
  ) : undefined

  // Fields only the approver fills, such as D4.2's conflict check: the
  // approver whose signature approves (or the earlier signer `reviewedBy`
  // names, such as D8.6's QA Officer) answers them while the record is
  // submitted, and nothing else; the writer sees them but cannot change them.
  const reviewed = tool.reviewFields ?? []

  const approving = reviewingTurn(toolId)

  // A review with no approving signature, decided by a select, such as
  // P2.1's Overall Decision, or by Approve, such as P3a.1's Review
  // Comments, is answered by whoever may approve it.
  const reviewing =
    reviewed.length > 0 &&
    view.state === "submitted" &&
    view.can.approve &&
    (approving === undefined || view.can.sign.includes(approving))

  // A column writer, such as D6.7's LD, changes only their columns of a
  // started draft: their table keeps its rows with every other column read
  // as set, the rest of the sheet is held back, and there is no Submit
  // (@imhogen/engine/records/column-writers).
  const columnWriter =
    view.record &&
    view.state === "draft" &&
    view.project.status === "active" &&
    !(await haltedFor(getDatabase(), projectId, toolId))
      ? columnsWrittenBy(
          toolId,
          await rolesOn(getDatabase(), session.user.id, projectId)
        )
      : undefined

  if (columnWriter) {
    const rows = formValues[columnWriter.field]

    sheetTool = asColumnWriter(
      sheetTool,
      columnWriter,
      Array.isArray(rows) ? rows.length : 0
    )
  }

  const heldBack = columnWriter
    ? tool.fields
        .map((field) => field.key)
        .filter((key) => key !== columnWriter.field)
    : reviewing
      ? tool.fields
          .map((field) => field.key)
          .filter((key) => !reviewed.includes(key))
      : reviewed

  const checks = tool.fields.flatMap((field) =>
    field.type === "table" && field.key === "triageChecklist"
      ? (field.prefilledRows ?? [])
      : []
  )

  // D3.9, once sent: the receipt the client received, to view or save.
  const receipt =
    toolId === PAYMENT_RECEIPT && view.state === "locked"
      ? await shownReceipt(
          getDatabase(),
          session.user.id,
          projectId,
          view.cycle
        )
      : null

  // What each PDF preview field shows this person: the PDF, or why not.
  // A tool run once per milestone shows its own cycle's records, such as
  // D3.4's D3.3.
  // A picked ID of another tool's rows opens that tool, such as P1.6's
  // SR-005 opening P1.4, and a row read from another tool's record opens
  // that record, such as a D7.4 vendor's D7.3 RFQ.
  const previews = await previewStates(
    getDatabase(),
    session.user.id,
    projectId,
    sheetTool,
    view.cycle,
    [
      ...(await pickPreviewSources(getDatabase(), projectId, toolId)),
      ...(await recordRowPreviews(getDatabase(), projectId, toolId, system)),
      // A D9.5 NCR opens the inspection run it came from.
      ...ncrPreviewSources(toolId, view.record?.payload),
      // A D9.6 rework order opens the NCR it fixes.
      ...(toolId === REWORK_ORDER
        ? reworkPreviewSources(view.record?.payload)
        : []),
      // D9.7 opens each inspection's latest run and each NCR.
      ...(toolId === RELEASE_CERTIFICATE
        ? releasePreviewSources({ ...view.record?.payload, ...system })
        : []),
    ]
  )

  // An email IMHOGEN sent the client reads as the email itself, once sent:
  // the client gets the message, not the sheet the staff fill in to send it.
  const clientEmail =
    asClient && isClientEmail(toolId)
      ? await clientEmailOf(getDatabase(), {
          tool: sheetTool,
          values: formValues,
          projectName: view.project.name,
          preparedBy: view.control?.preparedBy?.name ?? null,
          previews,
          recordId: view.record?.id,
          extra: receipt
            ? [
                {
                  label: "Payment receipt",
                  name: receipt.fileName,
                  href: receiptPath(projectId, view.cycle),
                  downloadHref: receiptPath(projectId, view.cycle, true),
                },
              ]
            : [],
        })
      : null

  // What the client still answers under the email, such as D2.11's
  // signatures.
  const kept = keptFields(toolId)

  const emailForm =
    clientEmail && kept.length > 0
      ? {
          ...sheetTool,
          // The client reads section titles without the sheet's numbers.
          fields: sheetTool.fields
            .filter((field) => kept.includes(field.key))
            .map((field) => ({
              ...field,
              label: unnumbered(field.label),
              ...(field.section && { section: unnumbered(field.section) }),
            })),
        }
      : null

  const body = agenda ? (
    <CalendarAgendaScreen
      projectId={projectId}
      cycle={view.cycle}
      recordId={view.record?.id}
      updatedAt={view.record?.updatedAt.toISOString()}
      saved={agenda.saved}
      meeting={agenda.meeting}
      team={agenda.team.map(({ personId, name, roles }) => ({
        personId,
        name,
        roles,
      }))}
      client={agenda.client}
      canWrite={
        view.can.write &&
        view.state !== "locked" &&
        view.project.status === "active"
      }
      save={saveDraftAction}
      sendInvite={sendCalendarInviteAction}
      ready={readyForMeetingAction}
    />
  ) : meeting?.asClient ? (
    <MeetingChoice
      recordId={view.record?.id}
      saved={meeting.saved}
      locked={view.state === "locked"}
      open={view.project.status === "active" && view.state === "draft"}
      choose={chooseMeetingTimeAction}
      propose={proposeMeetingTimeAction}
    />
  ) : meeting && (hasRecord || view.can.write) ? (
    <MeetingProposalScreen
      projectId={projectId}
      cycle={view.cycle}
      recordId={view.record?.id}
      updatedAt={view.record?.updatedAt.toISOString()}
      saved={meeting.saved}
      context={meeting.context}
      canWrite={
        view.can.write &&
        view.state !== "locked" &&
        view.project.status === "active"
      }
      save={saveDraftAction}
      sendTimes={sendMeetingTimesAction}
      confirm={confirmMeetingAction}
    />
  ) : editingWebForm ? (
    <ClientRequestForm
      track={editingWebForm.track}
      saved={editingWebForm.answers}
      savedFiles={clientFilesPayload
        .parse(values)
        .attachedFiles.map((file) => ({
          reference: file.fileLink,
          name: file.label,
        }))}
      submitLabel="Send the changes"
      submit={async (answers, files) => {
        "use server"

        return resubmitClientRequestAction({ projectId, answers, files })
      }}
    />
  ) : webForm ? (
    <div className="flex flex-col gap-8">
      {clientRequest ? (
        <ClientRequestTables
          request={clientRequest}
          changedFiles={changedFilesOf(clientChanges, values)}
        />
      ) : (
        <p className="text-muted-foreground">This project has no web form.</p>
      )}
      {view.record && (
        <RecordForm
          tool={tool}
          projectId={projectId}
          cycle={view.cycle}
          values={values}
          recordId={view.record.id}
          updatedAt={view.record.updatedAt.toISOString()}
          canWrite={false}
          canApprove={false}
          signable={[]}
          save={saveDraftAction}
          submit={submitRecordAction}
          sign={signFieldAction}
          checkSign={checkSignatureAction}
          approve={approveRecordAction}
          writerAction={writerAction}
        />
      )}
    </div>
  ) : triage ? (
    <TriageScreen
      projectId={projectId}
      cycle={view.cycle}
      recordId={view.record?.id}
      updatedAt={view.record?.updatedAt.toISOString()}
      files={triage.files}
      filesRecordId={triage.filesRecordId}
      checks={checks}
      saved={triagePayload.parse(view.record?.payload ?? {})}
      tier3={overview?.serviceTrack === "Tier_3"}
      canWrite={view.can.write}
      canApprove={view.can.approve}
      save={saveDraftAction}
      submit={submitRecordAction}
      approve={approveRecordAction}
      sendBack={sendBackRecordAction}
      sentBack={sentBack ?? undefined}
      writerAction={writerAction}
    />
  ) : alignment ? (
    <MeetingChoice
      recordId={alignment.recordId}
      saved={alignment.saved}
      locked={false}
      open={alignment.open && view.project.status === "active"}
      choose={chooseMeetingTimeAction}
      propose={proposeMeetingTimeAction}
      meetingName="feasibility & engineering alignment meeting"
    />
  ) : notSharedYet ? (
    <EmptyState
      drawing="gear"
      title="Not shared yet"
      description="IMHOGEN shares this with you once it is approved."
    />
  ) : asClient && isClientEmail(toolId) ? (
    clientEmail ? (
      <div className="flex flex-col gap-10">
        <ClientEmailView email={clientEmail} />
        {emailForm && (
          <RecordForm
            tool={emailForm}
            projectId={projectId}
            cycle={view.cycle}
            values={formValues}
            fills={fills}
            recordId={view.record?.id}
            updatedAt={view.record?.updatedAt.toISOString()}
            canWrite={view.can.write}
            canApprove={view.can.approve}
            signable={view.can.sign}
            save={saveDraftAction}
            submit={submitRecordAction}
            sign={signFieldAction}
            checkSign={checkSignatureAction}
            approve={approveRecordAction}
            sendBack={sendBackRecordAction}
            writerAction={writerAction}
          />
        )}
      </div>
    ) : (
      <EmptyState drawing="gear" title="Not sent yet" />
    )
  ) : !hasRecord && !view.can.write && !send && !tool.living ? (
    <EmptyState
      drawing="gear"
      title="Not started yet"
      description={startedBy ? `The ${startedBy} starts it.` : undefined}
    />
  ) : (
    <div className="flex flex-col gap-6">
      {deliveryBox}
      <RecordForm
        tool={sheetTool}
        projectId={projectId}
        cycle={view.cycle}
        values={formValues}
        fills={fills}
        recordId={view.record?.id}
        updatedAt={view.record?.updatedAt.toISOString()}
        canWrite={view.can.write || reviewing || columnWriter !== undefined}
        heldBack={heldBack}
        reviewing={reviewing || columnWriter !== undefined}
        canApprove={view.can.approve}
        signable={view.can.sign}
        signableRows={view.can.signRows}
        signRow={signRowAction}
        submittedAt={view.record?.submittedAt?.toISOString() ?? null}
        save={saveDraftAction}
        submit={submitRecordAction}
        sign={signFieldAction}
        checkSign={checkSignatureAction}
        approve={approveRecordAction}
        send={send}
        sendBack={sendBackRecordAction}
        sentBack={sentBack ?? undefined}
        writerAction={writerAction}
        conceptOptions={conceptOptions}
      />
      {meetingActions}
    </div>
  )

  // D1.5 and D1.6 have their own buttons and lock without approval, so
  // Request a change sits under the screen. The wrapper is always there, so
  // the screen keeps what it said when the button appears on lock.
  const sheet =
    agenda || (meeting && !meeting.asClient) ? (
      <div className="flex flex-col gap-6">
        {body}
        {writerAction && <SheetActions>{writerAction}</SheetActions>}
      </div>
    ) : (
      body
    )

  // A milestone's invoice tools, once its payment is reconciled (D3.8).
  const paid =
    [DRAFT_INVOICE, APPROVED_INVOICE, TRANSMITTED_INVOICE].includes(toolId) &&
    (await isCyclePaid(getDatabase(), projectId, view.cycle))

  // D3.5, once approved: the invoice the client receives, to view or save.
  const invoice =
    toolId === APPROVED_INVOICE && view.state === "locked"
      ? await shownInvoice(
          getDatabase(),
          session.user.id,
          projectId,
          view.cycle
        )
      : null

  return (
    <>
      <MobileBar className="xl:hidden" canInvite={canInvite} />
      <div className="drafting-grid min-h-svh py-[var(--inset)]">
        <AppSidebar
          name={session.user.name}
          canInvite={canInvite}
          project={overview ? projectNav(overview) : undefined}
        />
        <main className="table-wide table-home">
          <ToolSheet
            topBar={{
              title: `${view.toolId} ${view.toolName}`,
              iteration: view.control?.iteration,
              state: view.state,
              badges: (
                <>
                  {!clientEmail && deliveryChip}
                  {view.changeRequested && (
                    <span data-open="true" className="status-chip">
                      Change requested
                    </span>
                  )}
                </>
              ),
              action:
                clientRequest && !webForm ? (
                  <ClientRequestPanel request={clientRequest} />
                ) : undefined,
              exportHref:
                view.record && !notSharedYet
                  ? `/api/records/${view.record.id}/pdf`
                  : undefined,
              projectHref: `/projects/${projectId}`,
              projectName: view.project.name,
              tier: overview?.serviceTrack.replace("_", " "),
              requestId:
                view.control?.requestId ??
                clientRequest?.requestId ??
                undefined,
              control: clientEmail
                ? []
                : view.control
                  ? [
                      {
                        label: "Prepared by",
                        ...person(view.control.preparedBy),
                      },
                      {
                        label: "Checked by",
                        ...person(view.control.checkedBy),
                      },
                      {
                        label: "Date checked",
                        value: time(view.control.checkedAt),
                      },
                      {
                        label: "Date approved",
                        value: time(view.control.approvedAt),
                      },
                      {
                        label: "Started",
                        value: time(view.control.startedAt),
                      },
                      {
                        label: "Completed",
                        value: time(view.control.completedAt),
                        badge:
                          duration(view.control.durationSeconds)
                            .trim()
                            .slice(1, -1) || undefined,
                      },
                    ]
                  : [
                      "Prepared by",
                      "Checked by",
                      "Date checked",
                      "Date approved",
                      "Started",
                      "Completed",
                    ].map((label) => ({ label, value: "-" })),
            }}
          >
            {many && (
              <BackLink
                href={`/projects/${projectId}/tools/${toolId}`}
                className="border-y"
              >
                {`All ${plural(many.noun)}`}
              </BackLink>
            )}
            <CycleList
              toolId={view.toolId}
              href={`/projects/${projectId}/tools/${toolId}`}
              cycles={view.cycles}
              current={view.cycle}
            />
            {paid && <PaidBadge />}
            {invoice && (
              <InvoiceFile
                fileName={invoice.fileName}
                href={invoicePath(projectId, view.cycle)}
                downloadHref={invoicePath(projectId, view.cycle, true)}
              />
            )}
            {receipt && !clientEmail && (
              <InvoiceFile
                label="Payment receipt"
                fileName={receipt.fileName}
                href={receiptPath(projectId, view.cycle)}
                downloadHref={receiptPath(projectId, view.cycle, true)}
              />
            )}
            <ErmRecordApp>
              <PdfPreviews states={previews}>{sheet}</PdfPreviews>
            </ErmRecordApp>
            {view.record && comments && (
              <RecordComments
                recordId={view.record.id}
                threads={comments.map((thread) => ({
                  ...shownComment(thread),
                  replies: thread.replies.map(shownComment),
                  resolved: thread.resolvedAt !== null,
                  resolvedByName: thread.resolvedByName,
                }))}
                add={addCommentAction}
                resolve={resolveCommentAction}
                roleTitles={Object.fromEntries(getApp().roleTitles)}
              />
            )}
          </ToolSheet>
        </main>
      </div>
    </>
  )
}

// A tool the person's roles may not open, on a project they are on, says so
// with the side tree (it is listed there, greyed out). Anything else, a
// project they are not on or a client's staff tool, is not found.
async function noAccess(
  user: { id: string; name: string },
  projectId: string,
  toolId: string
) {
  let overview

  try {
    overview = await getProjectOverview(
      getDatabase(),
      user.id,
      projectId,
      registeredTools
    )
  } catch (error) {
    if (error instanceof PermissionDeniedError) {
      notFound()
    }

    throw error
  }

  const shut = overview.noAccess.find((each) => each.toolId === toolId)

  if (!shut) {
    notFound()
  }

  return (
    <ToolNoAccess
      name={user.name}
      canInvite={await isItAdmin(user.id)}
      project={projectNav(overview)}
      toolId={shut.toolId}
      toolName={shut.name}
    />
  )
}
