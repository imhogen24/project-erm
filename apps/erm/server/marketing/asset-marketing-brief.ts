import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import {
  defaultMandatoryLink,
  isImhogenLink,
} from "@/lib/asset-marketing-brief"
import type { FieldError } from "@imhogen/engine/records/validate"

const text = z.string().optional().catch("")

const row = z
  .object({
    feature: z.string().optional().catch(""),
    benefit: z.string().optional().catch(""),
    sourceRef: z.string().optional().catch(""),
  })
  .catch({ feature: "", benefit: "", sourceRef: "" })

const rows = z.array(row).catch([])

export function assetMarketingBriefStart(): JsonObject {
  return { mandatoryLink: defaultMandatoryLink }
}

export function assetMarketingBriefOnSubmit(payload: JsonObject) {
  const errors: FieldError[] = []

  const link = (text.parse(payload.mandatoryLink) ?? "").trim()

  if (link !== "" && !isImhogenLink(link)) {
    errors.push({
      field: "mandatoryLink",
      message: "Mandatory Link must be a web address on imhogen.com",
    })
  }

  const items = rows.parse(payload.features)

  const filled = items.filter(
    (item) =>
      (item.feature ?? "").trim() !== "" ||
      (item.benefit ?? "").trim() !== "" ||
      (item.sourceRef ?? "").trim() !== ""
  )

  if (filled.length === 0) {
    errors.push({
      field: "features",
      message: "Add at least one technical feature before submitting",
    })
  }

  filled.forEach((item) => {
    const rowIndex = items.indexOf(item)

    if ((item.feature ?? "").trim() === "") {
      errors.push({
        field: "features",
        row: rowIndex,
        column: "feature",
        message: "Enter a technical feature",
      })
    }

    if ((item.benefit ?? "").trim() === "") {
      errors.push({
        field: "features",
        row: rowIndex,
        column: "benefit",
        message: "Enter the client-facing benefit",
      })
    }

    if ((item.sourceRef ?? "").trim() === "") {
      errors.push({
        field: "features",
        row: rowIndex,
        column: "sourceRef",
        message: "Enter the source document reference",
      })
    }
  })

  return { values: {}, errors }
}
