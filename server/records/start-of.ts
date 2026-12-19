import type { JsonObject } from "@/db/schema"
import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import type { Transaction } from "@/server/audit/audit"
import { incomingInspectionStart } from "@/server/procurement/incoming-inspection"
import { purchaseOrderStart } from "@/server/procurement/purchase-order"
import { requestForQuotationStart } from "@/server/procurement/request-for-quotation"
import { vendorSelectionStart } from "@/server/procurement/vendor-selection"

// What a new record of a tool of many records starts on besides the row it
// is raised for, such as D7.3's delivery location and standard terms,
// D7.4's target item, the category, D7.5's vendor, terms and lines from
// the category's locked D7.4, or D7.6's lines its order still owes. An
// empty start of a tool that repeats on its own lock starts none.
export async function startOf(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  raisedFor: string
): Promise<JsonObject> {
  switch (toolId) {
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

    default: {
      return {}
    }
  }
}
