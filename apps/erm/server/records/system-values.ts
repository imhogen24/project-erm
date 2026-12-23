import type { Database } from "@/db"
import type { JsonObject, RecordState } from "@/db/schema"
import { COST_ESTIMATION } from "@/lib/cost-estimation"
import { HANDOFF } from "@/lib/handoff"
import { INITIAL_DRAFT } from "@/lib/initial-draft"
import { PROJECT_BRIEF, T3_QUOTE } from "@/lib/project-brief"
import { briefValues, quoteValues } from "@/server/brief/project-brief"
import { CAPABILITY, capabilityValues } from "@/server/capability/capability"
import { draftValues } from "@/server/contract/initial-draft"
import { costValues } from "@/server/cost/cost-estimation"
import {
  FEASIBILITY,
  feasibilityValues,
} from "@/server/feasibility/feasibility"
import { handoffValues } from "@/server/handoff/handoff"
import {
  NEEDS_ASSESSMENT,
  synthesisValues,
} from "@/server/needs/needs-assessment"
import { INTERNAL_REVIEW, reviewValues } from "@/server/review/internal-review"
import { RISK, riskValues } from "@/server/risk/risk"
import { SCOPE_OF_WORK, scopeValues } from "@/server/scope/scope-of-work"
import { T3_CONTRACT } from "@/lib/t3-contract"
import { PM_REVIEW } from "@/lib/pm-review"
import { fixedValues, shownFromValues } from "@imhogen/engine/fields/shown-from"
import { pmReviewValues } from "@/server/contract/pm-review"
import { FINANCE_REVIEW } from "@/lib/finance-review"
import { financeReviewValues } from "@/server/contract/finance-review"
import { EXECUTIVE_REVIEW } from "@/lib/executive-review"
import { executiveReviewValues } from "@/server/contract/executive-review"
import { BASELINE } from "@/lib/baseline"
import { baselineValues } from "@/server/contract/baseline"
import { TRANSMITTAL } from "@/lib/transmittal"
import { transmittalValues } from "@/server/contract/transmittal"
import { NEGOTIATION_INVITE } from "@/lib/negotiation-invite"
import { negotiationInviteValues } from "@/server/contract/negotiation-invite"
import { NEGOTIATION_NOTES } from "@/lib/negotiation-notes"
import { FINAL_CONTRACT } from "@/lib/final-contract"
import { SIGNATURE_CONTRACT } from "@/lib/signature-contract"
import { EXECUTED_CONTRACT } from "@/lib/executed-contract"
import { ARCHIVE } from "@/lib/archive"
import { INITIATION } from "@/lib/initiation"
import { initiationValues } from "@/server/contract/initiation"
import { PAYMENT_TERMS } from "@/lib/payment-terms"
import { paymentTermsValues } from "@/server/payments/payment-terms"
import { BILLING_TRIGGER } from "@/lib/billing-trigger"
import { billingTriggerValues } from "@/server/payments/billing-trigger"
import { DRAFT_INVOICE } from "@/lib/draft-invoice"
import { draftInvoiceValues } from "@/server/payments/draft-invoice"
import { APPROVED_INVOICE } from "@/lib/approved-invoice"
import { approvedInvoiceValues } from "@/server/payments/approved-invoice"
import { TRANSMITTED_INVOICE } from "@/lib/transmitted-invoice"
import { transmittedInvoiceValues } from "@/server/payments/transmitted-invoice"
import { BANK_STATEMENT_LOG } from "@/lib/bank-statement-log"
import { bankLogValues } from "@/server/payments/bank-statement-log"
import { RECONCILED_PAYMENT } from "@/lib/reconciled-payment"
import { reconciledValues } from "@/server/payments/reconciled-payment"
import { PAYMENT_RECORD } from "@/lib/payment-record"
import { paymentRecordValues } from "@/server/payments/payment-record"
import { PAYMENT_RECEIPT } from "@/lib/payment-receipt"
import { paymentReceiptValues } from "@/server/payments/payment-receipt"
import { UNBLOCK_NOTICE } from "@/lib/unblock-notice"
import { unblockValues } from "@/server/payments/unblock-notice"
import { OVERDUE_ACCOUNTS } from "@/lib/overdue-account"
import { overdueValues } from "@/server/payments/overdue-figures"
import { TECHNICAL_NOTES } from "@/lib/technical-notes"
import { technicalNotesValues } from "@/server/team/technical-notes"
import { RESOURCE_REQUEST } from "@/lib/resource-request"
import { resourceRequestValues } from "@/server/team/resource-request"
import { TEAM_ASSIGNMENT } from "@/lib/team-assignment"
import { assignmentValues } from "@/server/team/team-assignment"
import { ACCESS_LOG } from "@/lib/access-log"
import { accessLogValues } from "@/server/team/access-log"
import { KICKOFF_DECK } from "@/lib/kickoff-deck"
import { kickoffDeckValues } from "@/server/team/kickoff-deck"
import { KICKOFF_INVITE } from "@/lib/kickoff-invite"
import { kickoffInviteValues } from "@/server/team/kickoff-invite"
import { KICKOFF_NOTES } from "@/lib/kickoff-notes"
import { kickoffMinutesValues } from "@/server/team/kickoff-notes"
import { DRAFTING_ASSIGNMENT } from "@/lib/drafting-assignment"
import { LOCKED_BASELINE } from "@/lib/locked-baseline"
import { draftingAssignmentValues } from "@/server/team/drafting-assignment"
import { lockedBaselineValues } from "@/server/team/locked-baseline"
import { archiveValues } from "@/server/contract/archive"
import { executedValues } from "@/server/contract/executed-contract"
import { signatureValues } from "@/server/contract/signature-contract"
import { finalContractValues } from "@/server/contract/final-contract"
import { negotiationNotesValues } from "@/server/contract/negotiation-notes"
import { t3ContractValues } from "@/server/contract/t3-contract"
import { tools } from "@imhogen/engine/tools/registry"
import { EDDMS_HUB } from "@/lib/eddms-hub"
import { eddmsHubValues } from "@/server/drafting/eddms-hub"
import { DELIVERY_TRANSMITTAL } from "@/lib/delivery-transmittal"
import { deliveryTransmittalValues } from "@/server/review/delivery-transmittal"
import { PRESENTATION_INVITE } from "@/lib/presentation-invite"
import { presentationInviteValues } from "@/server/review/presentation-invite"
import { PRESENTATION_NOTES } from "@/lib/presentation-notes"
import { presentationNotesValues } from "@/server/review/presentation-notes"
import { CLIENT_FEEDBACK } from "@/lib/client-feedback"
import { clientFeedbackValues } from "@/server/review/client-feedback"
import { REVISION_LOG } from "@/lib/revision-log"
import { revisionLogValues } from "@/server/review/revision-log"
import { PHASE_CLOSURE } from "@/lib/phase-closure"
import { BILL_OF_MATERIALS } from "@/lib/bill-of-materials"
import { PROCUREMENT_LIST } from "@/lib/procurement-list"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import { INVENTORY_LEDGER } from "@/lib/inventory-ledger"
import { IN_PROCESS_QC } from "@/lib/in-process-qc"
import { COMPLETION_NOTICE } from "@/lib/completion-notice"
import { completionValues } from "@/server/fabrication/completion"
import { QA_CHECKLIST } from "@/lib/qa-checklist"
import { qaChecklistValues } from "@/server/testing/qa-checklist"
import { VISUAL_INSPECTION } from "@/lib/visual-inspection"
import { DIMENSIONAL_AUDIT } from "@/lib/dimensional-audit"
import { dimensionalAuditValues } from "@/server/quality/dimensional-audit"
import { LOAD_FUNCTION_TEST } from "@/lib/load-function-test"
import { loadFunctionTestValues } from "@/server/quality/load-function-test"
import { NCR } from "@/lib/ncr"
import { REWORK_ORDER } from "@/lib/rework-order"
import { reworkValues } from "@/server/quality/rework"
import { RELEASE_CERTIFICATE } from "@/lib/release-certificate"
import { releaseValues } from "@/server/quality/release"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import { TECHNICAL_AUTHORING } from "@/lib/technical-authoring"
import { TECHNICAL_DATA_PACKAGE } from "@/lib/technical-data-package"
import { VAULT_LOCK } from "@/lib/vault-lock"
import { LESSONS_LEARNED } from "@/lib/lessons-learned"
import { HANDOVER_NOTICE } from "@/lib/handover-notice"
import { FINAL_BILLING } from "@/lib/final-billing"
import { handoverValues } from "@/server/documentation/handover-notice"
import { lessonsValues } from "@/server/documentation/lessons-learned"
import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import { waybillValues } from "@/server/delivery/dispatch-waybill"
import { POST_TRANSIT_INSPECTION } from "@/lib/post-transit-inspection"
import { inspectionValues } from "@/server/delivery/post-transit-inspection"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { acceptanceValues } from "@/server/delivery/site-acceptance"
import { certificateValues } from "@/server/delivery/handover-certificate"
import { TRAINING_SYLLABUS } from "@/lib/training-syllabus"
import { trainingValues } from "@/server/support/training-syllabus"
import { COMPETENCY_LOG } from "@/lib/competency-log"
import { competencyValues } from "@/server/support/competency-log"
import { SUPPORT_TRACKER } from "@/lib/support-tracker"
import { trackerValues } from "@/server/support/support-tracker"
import { STAGE_VERIFICATION } from "@/lib/stage-verification"
import { verificationValues } from "@/server/rendering/stage-verification"
import { FINAL_OPERATIONAL_AUDIT } from "@/lib/final-operational-audit"
import { auditValues } from "@/server/support/final-operational-audit"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { closureValues } from "@/server/support/project-ledger-closure"
import { billingValues } from "@/server/delivery/final-billing"
import { vaultValues } from "@/server/documentation/vault-lock"
import { packageValues } from "@/server/documentation/technical-data-package"
import { authoringValues } from "@/server/documentation/technical-authoring"
import { deliveryValues } from "@/server/quality/delivery"
import { AS_BUILT_MODIFICATION } from "@/lib/as-built-modification"
import { asBuiltValues } from "@/server/records/as-built-modification"
import { ncrValues, raisedNcrNumbers } from "@/server/quality/ncrs"
import { visualInspectionValues } from "@/server/quality/visual-inspection"
import { JOB_PROCESS } from "@/lib/job-process"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { SAFETY_BRIEFING } from "@/lib/safety-briefing"
import { TOOLING_CHECKLIST } from "@/lib/tooling-checklist"
import { inProcessQcValues } from "@/server/fabrication/in-process-qc"
import { jobProcessValues } from "@/server/fabrication/job-process"
import { routingTravelerValues } from "@/server/fabrication/routing-traveler"
import { safetyBriefingValues } from "@/server/fabrication/safety-briefing"
import { toolingChecklistValues } from "@/server/fabrication/tooling-checklist"
import { purchaseOrderValues } from "@/server/procurement/purchase-order"
import { incomingInspectionValues } from "@/server/procurement/incoming-inspection"
import { inventoryLedgerValues } from "@/server/procurement/inventory-ledger"
import { vendorSelectionValues } from "@/server/procurement/vendor-selection"
import { requestForQuotationValues } from "@/server/procurement/request-for-quotation"
import { procurementListValues } from "@/server/procurement/procurement-list"
import { billOfMaterialsValues } from "@/server/procurement/bill-of-materials"
import { phaseClosureValues } from "@/server/review/phase-closure"
import { SCOPE_ASSESSMENT } from "@/lib/scope-assessment"
import { scopeAssessmentValues } from "@/server/review/scope-assessment"
import { REVISION_TICKETS } from "@/lib/revision-tickets"
import { REVISED_TDP } from "@/lib/revised-tdp"
import { REVISION_QA } from "@/lib/revision-qa"
import { revisedTdpValues } from "@/server/review/revised-tdp"
import { revisionQaValues } from "@/server/review/revision-qa"
import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import { acceptanceFormValues } from "@/server/review/acceptance-form"
import { revisionTicketsValues } from "@/server/review/revision-tickets"

// The record a tool's system values are worked out for. A tool with no record
// yet is "notStarted".
export type ShownRecord = {
  id: string
  state: RecordState | "notStarted"
  payload: JsonObject
} | null

// What the system fills into a tool's fields, read live from the project, its
// request and its other records, as the tool page shows it over the saved
// answers, with what each field shown from another field's answer says.
// Empty for a tool with no such fields. `writer` is the name of the person
// writing D1.8, shown as its author until it is submitted. `cycle` is the
// payment milestone cycle shown, for a tool run once per milestone.
export async function systemValuesOf(
  database: Database,
  projectId: string,
  toolId: string,
  record: ShownRecord,
  writer?: string,
  cycle = 1
): Promise<JsonObject> {
  const values = await workedOut(
    database,
    projectId,
    toolId,
    record,
    writer,
    cycle
  )

  const tool = tools.getTool(toolId)

  if (!tool) {
    return values
  }

  return {
    ...values,
    ...shownFromValues(tool, record?.payload ?? {}),
    ...fixedValues(tool),
  }
}

async function workedOut(
  database: Database,
  projectId: string,
  toolId: string,
  record: ShownRecord,
  writer: string | undefined,
  cycle: number
): Promise<JsonObject> {
  const payload = record?.payload ?? {}
  const state = record?.state ?? "notStarted"

  switch (toolId) {
    case NEEDS_ASSESSMENT: {
      return await synthesisValues(
        database,
        projectId,
        record
          ? {
              id: record.id,
              state: record.state === "notStarted" ? "draft" : record.state,
            }
          : null,
        writer
      )
    }

    case INTERNAL_REVIEW: {
      return await reviewValues(database, projectId)
    }

    case CAPABILITY: {
      return await capabilityValues(database, projectId, payload)
    }

    case RISK: {
      return await riskValues(database, projectId, payload)
    }

    case FEASIBILITY: {
      return await feasibilityValues(database, projectId, payload)
    }

    case SCOPE_OF_WORK: {
      return await scopeValues(database, projectId, { state, payload })
    }

    case COST_ESTIMATION: {
      return await costValues(database, projectId, { state, payload })
    }

    case PROJECT_BRIEF: {
      return await briefValues(database, projectId)
    }

    case T3_QUOTE: {
      return await quoteValues(database, projectId)
    }

    case HANDOFF: {
      return await handoffValues(database, projectId)
    }

    case INITIAL_DRAFT: {
      return await draftValues(database, projectId)
    }

    case T3_CONTRACT: {
      return await t3ContractValues(database, projectId, payload)
    }

    case PM_REVIEW: {
      return await pmReviewValues(database, projectId)
    }

    case FINANCE_REVIEW: {
      return await financeReviewValues(database, projectId)
    }

    case EXECUTIVE_REVIEW: {
      return await executiveReviewValues(database, projectId)
    }

    case BASELINE: {
      return await baselineValues(database, projectId)
    }

    case TRANSMITTAL: {
      return await transmittalValues(database, projectId, payload)
    }

    case NEGOTIATION_INVITE: {
      return await negotiationInviteValues(database, projectId, payload)
    }

    case NEGOTIATION_NOTES: {
      return await negotiationNotesValues(database, projectId, payload)
    }

    case FINAL_CONTRACT: {
      return await finalContractValues(database, projectId, payload)
    }

    case SIGNATURE_CONTRACT: {
      return await signatureValues(database, projectId, payload)
    }

    case EXECUTED_CONTRACT: {
      return await executedValues(database, projectId, payload)
    }

    case ARCHIVE: {
      return await archiveValues(database, projectId, payload)
    }

    case INITIATION: {
      return await initiationValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case TEAM_ASSIGNMENT: {
      return await assignmentValues(database, projectId, payload)
    }

    case PAYMENT_TERMS: {
      return await paymentTermsValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case PAYMENT_RECORD: {
      return await paymentRecordValues(
        database,
        projectId,
        record ? { payload } : null
      )
    }

    case BILLING_TRIGGER: {
      return await billingTriggerValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case DRAFT_INVOICE: {
      return await draftInvoiceValues(
        database,
        projectId,
        record ? { payload } : null
      )
    }

    case APPROVED_INVOICE: {
      return await approvedInvoiceValues(
        database,
        projectId,
        record ? { payload } : null,
        cycle
      )
    }

    case TRANSMITTED_INVOICE: {
      return await transmittedInvoiceValues(database, projectId, payload, cycle)
    }

    case BANK_STATEMENT_LOG: {
      return await bankLogValues(database, projectId, { state, payload }, cycle)
    }

    case RECONCILED_PAYMENT: {
      return await reconciledValues(
        database,
        projectId,
        { id: record?.id, state, payload },
        cycle
      )
    }

    case PAYMENT_RECEIPT: {
      return await paymentReceiptValues(database, projectId, payload, cycle)
    }

    case UNBLOCK_NOTICE: {
      return await unblockValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null,
        cycle
      )
    }

    case OVERDUE_ACCOUNTS: {
      return await overdueValues(database, projectId, { state, payload }, cycle)
    }

    case TECHNICAL_NOTES: {
      return await technicalNotesValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case RESOURCE_REQUEST: {
      return await resourceRequestValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case ACCESS_LOG: {
      return await accessLogValues(
        database,
        projectId,
        record ? { id: record.id, payload } : null
      )
    }

    case KICKOFF_DECK: {
      return await kickoffDeckValues(database, projectId, payload)
    }

    case KICKOFF_INVITE: {
      return await kickoffInviteValues(database, projectId, payload)
    }

    case KICKOFF_NOTES: {
      return await kickoffMinutesValues(database, projectId, payload)
    }

    case LOCKED_BASELINE: {
      return await lockedBaselineValues(database, projectId, payload)
    }

    case DRAFTING_ASSIGNMENT: {
      return await draftingAssignmentValues(database, projectId, payload)
    }

    case EDDMS_HUB: {
      return await eddmsHubValues(database, projectId, record, writer)
    }

    case DELIVERY_TRANSMITTAL: {
      return await deliveryTransmittalValues(database, projectId, payload)
    }

    case PRESENTATION_INVITE: {
      return presentationInviteValues(payload)
    }

    case PRESENTATION_NOTES: {
      return presentationNotesValues(payload)
    }

    case VENDOR_SELECTION: {
      return await vendorSelectionValues(database, projectId, record, writer)
    }

    case PURCHASE_ORDER: {
      return await purchaseOrderValues(database, projectId, record, writer)
    }

    case INCOMING_INSPECTION: {
      return await incomingInspectionValues(database, projectId, record)
    }

    case INVENTORY_LEDGER: {
      return await inventoryLedgerValues(database, projectId, record)
    }

    case TOOLING_CHECKLIST: {
      return toolingChecklistValues(payload)
    }

    case SAFETY_BRIEFING: {
      return safetyBriefingValues(payload)
    }

    case JOB_PROCESS: {
      return await jobProcessValues(database, projectId, payload)
    }

    case ROUTING_TRAVELER: {
      return routingTravelerValues(payload)
    }

    case IN_PROCESS_QC: {
      return inProcessQcValues(payload)
    }

    case COMPLETION_NOTICE: {
      return await completionValues(database, projectId, record, writer)
    }

    case QA_CHECKLIST: {
      return await qaChecklistValues(database, projectId, payload)
    }

    case VISUAL_INSPECTION: {
      return visualInspectionValues(payload)
    }

    case DIMENSIONAL_AUDIT: {
      return {
        ...dimensionalAuditValues(payload),
        ...(await raisedNcrNumbers(database, projectId, toolId, cycle)),
      }
    }

    case LOAD_FUNCTION_TEST: {
      return loadFunctionTestValues(payload)
    }

    case NCR: {
      return await ncrValues(database, projectId, payload)
    }

    case REWORK_ORDER: {
      return reworkValues(payload)
    }

    case DELIVERY_AUTHORIZATION: {
      return await deliveryValues(database, projectId, payload)
    }

    case AS_BUILT_MODIFICATION: {
      return await asBuiltValues(payload)
    }

    case TECHNICAL_AUTHORING: {
      return await authoringValues(database, projectId, payload)
    }

    case TECHNICAL_DATA_PACKAGE: {
      return await packageValues(database, projectId, payload)
    }

    case VAULT_LOCK: {
      return await vaultValues(database, projectId, payload)
    }

    case LESSONS_LEARNED: {
      return await lessonsValues(database, projectId, payload)
    }

    case HANDOVER_NOTICE: {
      return await handoverValues(database, projectId, { state, payload })
    }

    case FINAL_BILLING: {
      return await billingValues(database, projectId, { state, payload })
    }

    case DISPATCH_WAYBILL: {
      return await waybillValues(database, projectId, payload)
    }

    case POST_TRANSIT_INSPECTION: {
      return await inspectionValues(database, projectId, payload)
    }

    case SITE_ACCEPTANCE: {
      return await acceptanceValues(database, projectId, payload)
    }

    case HANDOVER_CERTIFICATE: {
      return await certificateValues(database, projectId, payload)
    }

    case TRAINING_SYLLABUS: {
      return await trainingValues(database, projectId, payload)
    }

    case COMPETENCY_LOG: {
      return await competencyValues(database, projectId, payload)
    }

    case SUPPORT_TRACKER: {
      return trackerValues(record)
    }

    case STAGE_VERIFICATION: {
      return verificationValues(record)
    }

    case FINAL_OPERATIONAL_AUDIT: {
      return await auditValues(database, projectId, payload)
    }

    case PROJECT_CLOSURE: {
      return await closureValues(database, projectId, payload)
    }

    case RELEASE_CERTIFICATE: {
      return await releaseValues(database, projectId, record)
    }

    case REQUEST_FOR_QUOTATION: {
      return await requestForQuotationValues(database, record, writer)
    }

    case PROCUREMENT_LIST: {
      return await procurementListValues(database, projectId, record, writer)
    }

    case BILL_OF_MATERIALS: {
      return await billOfMaterialsValues(database, projectId, record, writer)
    }

    case PHASE_CLOSURE: {
      return await phaseClosureValues(database, projectId, payload)
    }

    case REVISION_LOG: {
      return await revisionLogValues(database, projectId, payload, cycle)
    }

    case SCOPE_ASSESSMENT: {
      return await scopeAssessmentValues(database, projectId, payload)
    }

    case REVISION_TICKETS: {
      return await revisionTicketsValues(database, projectId, record)
    }

    case REVISED_TDP: {
      return await revisedTdpValues(database, projectId, record, writer, cycle)
    }

    case REVISION_QA: {
      return await revisionQaValues(database, projectId, record)
    }

    case ACCEPTANCE_FORM: {
      return await acceptanceFormValues(database, projectId, record, cycle)
    }

    case CLIENT_FEEDBACK: {
      return await clientFeedbackValues(database, projectId, cycle, payload)
    }

    default: {
      return {}
    }
  }
}
