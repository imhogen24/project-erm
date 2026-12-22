import type { JsonObject } from "@/db/schema"
import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import { IN_PROCESS_QC } from "@/lib/in-process-qc"
import { JOB_PROCESS } from "@/lib/job-process"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { SAFETY_BRIEFING } from "@/lib/safety-briefing"
import { TOOLING_CHECKLIST } from "@/lib/tooling-checklist"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import type { Transaction } from "@imhogen/engine/audit"
import { inProcessQcStart } from "@/server/fabrication/in-process-qc"
import { VISUAL_INSPECTION } from "@/lib/visual-inspection"
import { DIMENSIONAL_AUDIT } from "@/lib/dimensional-audit"
import { dimensionalAuditStart } from "@/server/quality/dimensional-audit"
import { LOAD_FUNCTION_TEST } from "@/lib/load-function-test"
import { loadFunctionTestStart } from "@/server/quality/load-function-test"
import { visualInspectionStart } from "@/server/quality/visual-inspection"
import { jobProcessStart } from "@/server/fabrication/job-process"
import { routingTravelerStart } from "@/server/fabrication/routing-traveler"
import { safetyBriefingStart } from "@/server/fabrication/safety-briefing"
import { toolingChecklistStart } from "@/server/fabrication/tooling-checklist"
import { incomingInspectionStart } from "@/server/procurement/incoming-inspection"
import { purchaseOrderStart } from "@/server/procurement/purchase-order"
import { requestForQuotationStart } from "@/server/procurement/request-for-quotation"
import { vendorSelectionStart } from "@/server/procurement/vendor-selection"
import { COMPETENCY_LOG } from "@/lib/competency-log"
import { competencyStart } from "@/server/support/competency-log"

// What a new record of a tool of many records starts on besides the row it
// is raised for, such as D7.3's delivery location and standard terms,
// D7.4's target item, the category, D7.5's vendor, terms and lines from
// the category's locked D7.4, D7.6's lines its order still owes, or
// D8.2's five checks with `writer`, the person raising it, as its
// supervisor, or D12.2's operator from D11.3. An empty start of a tool that repeats on its own lock starts
// none.
export async function startOf(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  raisedFor: string,
  writer?: string
): Promise<JsonObject> {
  switch (toolId) {
    case TOOLING_CHECKLIST: {
      return toolingChecklistStart(writer)
    }

    case SAFETY_BRIEFING: {
      return safetyBriefingStart(writer)
    }

    case JOB_PROCESS: {
      return jobProcessStart(writer)
    }

    case ROUTING_TRAVELER: {
      return routingTravelerStart(writer)
    }

    case IN_PROCESS_QC: {
      return inProcessQcStart()
    }

    case VISUAL_INSPECTION: {
      return visualInspectionStart(database, projectId)
    }

    case DIMENSIONAL_AUDIT: {
      return dimensionalAuditStart(database, projectId)
    }

    case LOAD_FUNCTION_TEST: {
      return loadFunctionTestStart(database, projectId)
    }

    case REQUEST_FOR_QUOTATION: {
      return requestForQuotationStart()
    }

    case VENDOR_SELECTION: {
      return vendorSelectionStart(raisedFor)
    }

    case PURCHASE_ORDER: {
      return purchaseOrderStart(database, projectId, raisedFor)
    }

    case INCOMING_INSPECTION: {
      return incomingInspectionStart(database, projectId, raisedFor)
    }

    case COMPETENCY_LOG: {
      return competencyStart(database, projectId, raisedFor, writer)
    }

    default: {
      return {}
    }
  }
}
