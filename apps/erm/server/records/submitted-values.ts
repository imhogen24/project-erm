import type { JsonObject } from "@/db/schema"
import { COST_ESTIMATION } from "@/lib/cost-estimation"
import type { Transaction } from "@imhogen/engine/audit"
import { PROJECT_BRIEF, T3_QUOTE } from "@/lib/project-brief"
import { briefOnSubmit, quoteOnSubmit } from "@/server/brief/project-brief"
import { costOnSubmit } from "@/server/cost/cost-estimation"
import { PAYMENT_TERMS } from "@/lib/payment-terms"
import { paymentTermsOnSubmit } from "@/server/payments/payment-terms"
import { DRAFT_INVOICE } from "@/lib/draft-invoice"
import { draftInvoiceOnSubmit } from "@/server/payments/draft-invoice"
import { BANK_STATEMENT_LOG } from "@/lib/bank-statement-log"
import { bankLogOnSubmit } from "@/server/payments/bank-check-submit"
import { RECONCILED_PAYMENT } from "@/lib/reconciled-payment"
import { reconciledOnSubmit } from "@/server/payments/reconciled-submit"
import { LOCKED_BASELINE } from "@/lib/locked-baseline"
import { lockedBaselineOnSubmit } from "@/server/team/locked-baseline"

import { PRESENTATION_INVITE } from "@/lib/presentation-invite"
import { presentationOnSubmit } from "@/server/review/presentation-digest"
import { CLIENT_FEEDBACK } from "@/lib/client-feedback"
import { clientFeedbackOnSubmit } from "@/server/review/client-feedback"
import { PHASE_CLOSURE } from "@/lib/phase-closure"
import { PROCUREMENT_LIST } from "@/lib/procurement-list"
import { procurementListOnSubmit } from "@/server/procurement/procurement-list"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import { INVENTORY_LEDGER } from "@/lib/inventory-ledger"
import { purchaseOrderOnSubmit } from "@/server/procurement/purchase-order"
import { incomingInspectionOnSubmit } from "@/server/procurement/incoming-inspection"
import { inventoryLedgerOnSubmit } from "@/server/procurement/inventory-ledger"
import { vendorSelectionOnSubmit } from "@/server/procurement/vendor-selection"
import { phaseClosureOnSubmit } from "@/server/review/phase-closure"

import type { FieldError } from "@imhogen/engine/records/validate"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { routingTravelerOnSubmit } from "@/server/fabrication/batch-qc"
import { COMPLETION_NOTICE } from "@/lib/completion-notice"
import { completionOnSubmit } from "@/server/fabrication/completion"
import { VISUAL_INSPECTION } from "@/lib/visual-inspection"
import { DIMENSIONAL_AUDIT } from "@/lib/dimensional-audit"
import { dimensionalAuditOnSubmit } from "@/server/quality/dimensional-audit"
import { LOAD_FUNCTION_TEST } from "@/lib/load-function-test"
import { loadFunctionTestProblems } from "@/server/quality/load-function-test"
import { REWORK_ORDER } from "@/lib/rework-order"
import { reworkProblems } from "@/server/quality/rework"
import { RELEASE_CERTIFICATE } from "@/lib/release-certificate"
import { HANDOVER_NOTICE } from "@/lib/handover-notice"
import { FINAL_BILLING } from "@/lib/final-billing"
import { POST_TRANSIT_INSPECTION } from "@/lib/post-transit-inspection"
import { inspectionOnSubmit } from "@/server/delivery/post-transit-inspection"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { acceptanceOnSubmit } from "@/server/delivery/site-acceptance"
import { handoverOnSubmit } from "@/server/documentation/handover-notice"
import { billingOnSubmit } from "@/server/delivery/final-billing"
import { releaseOnSubmit } from "@/server/quality/release"
import { DELIVERY_AUTHORIZATION } from "@/lib/delivery-authorization"
import { deliveryProblems } from "@/server/quality/delivery"
import { TECHNICAL_AUTHORING } from "@/lib/technical-authoring"
import { authoringProblems } from "@/server/documentation/technical-authoring"
import { visualInspectionProblems } from "@/server/quality/visual-inspection"
import { COMPETENCY_LOG } from "@/lib/competency-log"
import { competencyOnSubmit } from "@/server/support/competency-log"
import { SUPPORT_TRACKER } from "@/lib/support-tracker"
import { STAGE_VERIFICATION } from "@/lib/stage-verification"
import { verificationOnSubmit } from "@/server/rendering/stage-verification"
import { trackerOnSubmit } from "@/server/support/support-tracker"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { closureOnSubmit } from "@/server/support/project-ledger-closure"
import { MDS_1_2 } from "@/lib/asset-marketing-brief"
import { assetMarketingBriefOnSubmit } from "@/server/marketing/asset-marketing-brief"
import { MDS_1_3 } from "@/lib/visual-content-manifest"
import { visualContentManifestOnSubmit } from "@/server/marketing/visual-content-manifest"

// What a tool works out from its own answers when it is submitted, such as
// D1.14's totals, stored with the submitted copy so the workflow can read
// them; and what stops the submit while those sums are wrong.
export async function submittedValues(
  transaction: Pick<Transaction, "select">,
  record: {
    toolId: string
    projectId: string
    cycle: number
    payload: JsonObject
  }
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  switch (record.toolId) {
    case COST_ESTIMATION: {
      return costOnSubmit(transaction, record.projectId, record.payload)
    }

    case CLIENT_FEEDBACK: {
      return clientFeedbackOnSubmit(transaction, record.projectId, record.cycle)
    }

    case PHASE_CLOSURE: {
      return phaseClosureOnSubmit(transaction, record.projectId)
    }

    case INVENTORY_LEDGER: {
      return inventoryLedgerOnSubmit(transaction, record.projectId)
    }

    case PROCUREMENT_LIST: {
      return procurementListOnSubmit(
        transaction,
        record.projectId,
        record.payload
      )
    }

    case LOAD_FUNCTION_TEST: {
      return { values: {}, errors: loadFunctionTestProblems(record.payload) }
    }

    case REWORK_ORDER: {
      return { values: {}, errors: reworkProblems(record.payload) }
    }

    case DELIVERY_AUTHORIZATION: {
      return { values: {}, errors: deliveryProblems(record.payload) }
    }

    case TECHNICAL_AUTHORING: {
      return { values: {}, errors: authoringProblems(record.payload) }
    }

    case RELEASE_CERTIFICATE: {
      return releaseOnSubmit(transaction, record.projectId, record.payload)
    }

    case HANDOVER_NOTICE: {
      return handoverOnSubmit(transaction, record.projectId, record.payload)
    }

    case FINAL_BILLING: {
      return billingOnSubmit(transaction, record.projectId, record.payload)
    }

    case POST_TRANSIT_INSPECTION: {
      return inspectionOnSubmit(transaction, record.projectId, record.payload)
    }

    case SITE_ACCEPTANCE: {
      return acceptanceOnSubmit(transaction, record.projectId, record.payload)
    }

    case DIMENSIONAL_AUDIT: {
      return dimensionalAuditOnSubmit(record.payload)
    }

    case VISUAL_INSPECTION: {
      return { values: {}, errors: visualInspectionProblems(record.payload) }
    }

    case COMPLETION_NOTICE: {
      return completionOnSubmit(transaction, record.projectId, record.payload)
    }

    case ROUTING_TRAVELER: {
      return routingTravelerOnSubmit(
        transaction,
        record.projectId,
        record.payload
      )
    }

    case VENDOR_SELECTION: {
      return vendorSelectionOnSubmit(
        transaction,
        record.projectId,
        record.payload
      )
    }

    case PURCHASE_ORDER: {
      return purchaseOrderOnSubmit(
        transaction,
        record.projectId,
        record.payload
      )
    }

    case INCOMING_INSPECTION: {
      return incomingInspectionOnSubmit(
        transaction,
        record.projectId,
        record.payload
      )
    }

    case PRESENTATION_INVITE: {
      return presentationOnSubmit(transaction, record.projectId, record.payload)
    }

    case PROJECT_BRIEF: {
      return briefOnSubmit(transaction, record.projectId, record.payload)
    }

    case T3_QUOTE: {
      return quoteOnSubmit(record.payload)
    }

    case PAYMENT_TERMS: {
      return paymentTermsOnSubmit(transaction, record.projectId, record.payload)
    }

    case DRAFT_INVOICE: {
      return draftInvoiceOnSubmit(record.payload)
    }

    case BANK_STATEMENT_LOG: {
      return bankLogOnSubmit(
        transaction,
        record.projectId,
        record.cycle,
        record.payload
      )
    }

    case RECONCILED_PAYMENT: {
      return reconciledOnSubmit(transaction, record.projectId, record.cycle)
    }

    case LOCKED_BASELINE: {
      return lockedBaselineOnSubmit(record.payload)
    }

    case COMPETENCY_LOG: {
      return competencyOnSubmit(transaction, record.projectId, record.payload)
    }

    case SUPPORT_TRACKER: {
      return trackerOnSubmit(record.payload)
    }

    case PROJECT_CLOSURE: {
      return closureOnSubmit(transaction, record.projectId, record.payload)
    }

    case MDS_1_2: {
      return assetMarketingBriefOnSubmit(record.payload)
    }

    case MDS_1_3: {
      return visualContentManifestOnSubmit(record.payload)
    }

    case STAGE_VERIFICATION: {
      return verificationOnSubmit(record.payload)
    }

    default: {
      return { values: {}, errors: [] }
    }
  }
}
