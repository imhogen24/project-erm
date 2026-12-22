import type { JsonObject } from "@/db/schema"
import { BANK_STATEMENT_LOG, bankLogCells } from "@/lib/bank-statement-log"
import { HANDOVER_NOTICE, handoverCells } from "@/lib/handover-notice"
import { FINAL_BILLING, billingCells } from "@/lib/final-billing"
import { COST_ESTIMATION, costCells } from "@/lib/cost-estimation"
import { DRAFT_INVOICE, invoiceCells } from "@/lib/draft-invoice"
import { T3_QUOTE, quoteCells } from "@/lib/project-brief"
import { PURCHASE_ORDER, orderCells } from "@/lib/purchase-order"
import { SUPPORT_TRACKER, trackerCells } from "@/lib/support-tracker"
import { STAGE_VERIFICATION, verificationCells } from "@/lib/stage-verification"

export function hasLiveValues(toolId: string) {
  return (
    toolId === COST_ESTIMATION ||
    toolId === T3_QUOTE ||
    toolId === DRAFT_INVOICE ||
    toolId === PURCHASE_ORDER ||
    toolId === BANK_STATEMENT_LOG ||
    toolId === HANDOVER_NOTICE ||
    toolId === FINAL_BILLING ||
    toolId === SUPPORT_TRACKER ||
    toolId === STAGE_VERIFICATION
  )
}

// What a tool's system cells show while the sheet is being typed, worked out
// from what is typed: a field's value by its key, and a table's rows with
// their system cells filled in. Undefined for a tool with no such sums.
export function liveValues(
  toolId: string,
  values: JsonObject
): JsonObject | undefined {
  switch (toolId) {
    case COST_ESTIMATION: {
      return costCells(values)
    }

    case T3_QUOTE: {
      return quoteCells(values)
    }

    case DRAFT_INVOICE: {
      return invoiceCells(values)
    }

    case BANK_STATEMENT_LOG: {
      return bankLogCells(values)
    }

    case HANDOVER_NOTICE: {
      return handoverCells(values)
    }

    case FINAL_BILLING: {
      return billingCells(values)
    }

    case PURCHASE_ORDER: {
      return orderCells(values)
    }

    case SUPPORT_TRACKER: {
      return trackerCells(values)
    }

    case STAGE_VERIFICATION: {
      return verificationCells(values)
    }

    default: {
      return undefined
    }
  }
}
