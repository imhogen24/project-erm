import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { NO, YES } from "@/lib/visual-content-manifest"
import type { FieldError } from "@imhogen/engine/records/validate"

const text = z.string().optional().catch("")

const imageRow = z
  .object({
    assetName: z.string().optional().catch(""),
    assetType: z.string().optional().catch(""),
    fileLink: z.string().optional().catch(""),
    description: z.string().optional().catch(""),
  })
  .catch({ assetName: "", assetType: "", fileLink: "", description: "" })

const videoRow = z
  .object({
    assetName: z.string().optional().catch(""),
    duration: z.union([z.string(), z.number()]).optional().catch(""),
    fileLink: z.string().optional().catch(""),
    purpose: z.string().optional().catch(""),
  })
  .catch({ assetName: "", duration: "", fileLink: "", purpose: "" })

const rows = <T>(schema: z.ZodType<T>) => z.array(schema).catch([])

function filled(value: string | undefined) {
  return (value ?? "").trim() !== ""
}

function filledDuration(value: string | number | undefined) {
  if (value === undefined) {
    return false
  }

  return String(value).trim() !== ""
}

export function visualContentManifestOnSubmit(payload: JsonObject) {
  const errors: FieldError[] = []

  const images = rows(imageRow).parse(payload.imageAssets)

  const filledImages = images.filter(
    (row) =>
      filled(row.assetName) ||
      filled(row.assetType) ||
      filled(row.fileLink) ||
      filled(row.description)
  )

  if (filledImages.length === 0) {
    errors.push({
      field: "imageAssets",
      message: "Add at least one image asset before submitting",
    })
  }

  filledImages.forEach((row) => {
    const rowIndex = images.indexOf(row)
    const assetName = row.assetName ?? ""
    const assetType = row.assetType ?? ""
    const fileLink = row.fileLink ?? ""
    const description = row.description ?? ""

    if (!filled(assetName)) {
      errors.push({
        field: "imageAssets",
        row: rowIndex,
        column: "assetName",
        message: "Enter an asset name",
      })
    }

    if (!filled(assetType)) {
      errors.push({
        field: "imageAssets",
        row: rowIndex,
        column: "assetType",
        message: "Select a type",
      })
    }

    if (!filled(fileLink)) {
      errors.push({
        field: "imageAssets",
        row: rowIndex,
        column: "fileLink",
        message: "Upload an image file",
      })
    }

    if (!filled(description)) {
      errors.push({
        field: "imageAssets",
        row: rowIndex,
        column: "description",
        message: "Enter a description",
      })
    }
  })

  const videos = rows(videoRow).parse(payload.videoAssets)

  const filledVideos = videos.filter(
    (row) =>
      filled(row.assetName) ||
      filledDuration(row.duration) ||
      filled(row.fileLink) ||
      filled(row.purpose)
  )

  filledVideos.forEach((row) => {
    const rowIndex = videos.indexOf(row)
    const assetName = row.assetName ?? ""
    const duration = row.duration
    const fileLink = row.fileLink ?? ""
    const purpose = row.purpose ?? ""

    if (!filled(assetName)) {
      errors.push({
        field: "videoAssets",
        row: rowIndex,
        column: "assetName",
        message: "Enter an asset name",
      })
    }

    if (!filledDuration(duration)) {
      errors.push({
        field: "videoAssets",
        row: rowIndex,
        column: "duration",
        message: "Enter the duration in seconds",
      })
    }

    if (!filled(fileLink)) {
      errors.push({
        field: "videoAssets",
        row: rowIndex,
        column: "fileLink",
        message: "Upload a video file",
      })
    }

    if (!filled(purpose)) {
      errors.push({
        field: "videoAssets",
        row: rowIndex,
        column: "purpose",
        message: "Enter the marketing purpose",
      })
    }
  })

  const watermark = (text.parse(payload.watermarkApplied) ?? "").trim()
  const safety = (text.parse(payload.safetyViolations) ?? "").trim()
  const cleared = (text.parse(payload.assetsCleared) ?? "").trim()

  if (watermark !== "" && watermark !== YES) {
    errors.push({
      field: "watermarkApplied",
      message: "Watermark must be marked Yes before submitting",
    })
  }

  if (safety !== "" && safety !== NO) {
    errors.push({
      field: "safetyViolations",
      message: "Safety violations must be marked No before submitting",
    })
  }

  if (cleared !== "" && cleared !== YES) {
    errors.push({
      field: "assetsCleared",
      message:
        "Assets must be cleared for public distribution before submitting",
    })
  }

  return { values: {}, errors }
}
