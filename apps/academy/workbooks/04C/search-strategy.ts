import { defineTool } from "@imhogen/engine/tools/define-tool"

import { SEARCH_STRATEGY } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { totalInWords } from "../totals"
import { reviews, searches } from "./search-tables"

const NOTICE = "Technical review"

const SEARCH_TOTALS = "Search totals"

const searchTotal = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: SEARCH_TOTALS,
})

// P3.1: what the review covers, and every search with the records it found.
export const searchStrategy = defineTool({
  id: SEARCH_STRATEGY,
  name: "Search & Keywords",
  workbook: "04C",
  tier: "both",
  fields: [
    {
      key: "notice",
      label: NOTICE,
      type: "instruction",
      content:
        "This is a technical review only. It is not a legal opinion on patents or on freedom to operate (FTO).",
      section: NOTICE,
    },
    ...registerFields(reviews, "lastReview", "Review limits totals"),
    ...registerFields(searches, "lastSearch", SEARCH_TOTALS),
    searchTotal("totalRecords", "Total records"),
    searchTotal("duplicateRecords", "Duplicates"),
    searchTotal("uniqueRecords", "Unique records"),
  ],
})
